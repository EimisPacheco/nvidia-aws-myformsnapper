"""
MyFormSnapper - Document Upload Lambda Function (NVIDIA Version)
Receives document, creates embeddings using NVIDIA SageMaker, saves to S3
"""

import json
import os
import boto3
import logging
import hashlib
from datetime import datetime

# Configure logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Initialize AWS clients
sagemaker_runtime = boto3.client('sagemaker-runtime', region_name='us-east-1')
s3_client = boto3.client('s3', region_name='us-east-1')

# Environment variables
EMBEDDINGS_ENDPOINT = os.environ.get('EMBEDDINGS_ENDPOINT', 'nvidia-formsnapper-embeddings-endpoint')
S3_EMBEDDINGS_BUCKET = os.environ.get('S3_EMBEDDINGS_BUCKET')
S3_DOCS_BUCKET = os.environ.get('S3_DOCS_BUCKET')

def lambda_handler(event, context):
    """
    Upload document and create embeddings

    Expected input:
    {
        "fileName": "document.pdf",
        "text": "extracted text from document",
        "chunks": ["chunk1", "chunk2", ...]
    }

    Returns:
    {
        "success": true,
        "documentId": "unique-doc-id",
        "chunksProcessed": 91,
        "s3Key": "embeddings/unique-doc-id.json"
    }
    """

    # Enable CORS
    headers = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type,X-Api-Key',
        'Access-Control-Allow-Methods': 'POST,OPTIONS',
        'Content-Type': 'application/json'
    }

    # Handle OPTIONS preflight
    if event.get('httpMethod') == 'OPTIONS':
        return {
            'statusCode': 200,
            'headers': headers,
            'body': json.dumps({'message': 'OK'})
        }

    try:
        # Parse request body
        if isinstance(event.get('body'), str):
            body = json.loads(event['body'])
        else:
            body = event.get('body', {})

        file_name = body.get('fileName', 'unknown.txt')
        chunks = body.get('chunks', [])

        if not chunks:
            return {
                'statusCode': 400,
                'headers': headers,
                'body': json.dumps({
                    'error': 'Missing required field: chunks'
                })
            }

        logger.info(f"Processing document: {file_name} with {len(chunks)} chunks (NVIDIA embeddings)")

        # Generate document ID based on filename for overwrite detection
        filename_normalized = file_name.replace(' ', '_').lower()
        filename_hash = hashlib.md5(filename_normalized.encode()).hexdigest()[:8]
        document_id = f"{filename_normalized}_{filename_hash}"

        logger.info(f"Document ID: {document_id}")
        logger.info(f"Filename: {file_name}")

        # Check if document already exists (for overwrite detection)
        existing_doc = None
        try:
            response = s3_client.get_object(
                Bucket=S3_EMBEDDINGS_BUCKET,
                Key=f"documents/{document_id}.json"
            )
            existing_doc = json.loads(response['Body'].read().decode('utf-8'))
            logger.info(f"✏️  Document exists - will OVERWRITE: {file_name}")
        except s3_client.exceptions.NoSuchKey:
            logger.info(f"New document, proceeding with chunk-level deduplication")
        except Exception as e:
            logger.error(f"Error checking existing document: {e}")

        # Process chunks with chunk-level deduplication
        chunk_references = []
        stats = {
            'newChunks': 0,
            'duplicateChunks': 0,
            'failedChunks': 0
        }

        logger.info(f"Starting chunk-level deduplication...")

        for i, chunk in enumerate(chunks):
            try:
                # Extract chunk text
                if isinstance(chunk, dict):
                    chunk_text = chunk.get('text', '')
                    chunk_index = chunk.get('chunkIndex', i)
                else:
                    chunk_text = chunk
                    chunk_index = i

                if not chunk_text or len(chunk_text.strip()) == 0:
                    logger.warning(f"  Skipping empty chunk {i+1}")
                    stats['failedChunks'] += 1
                    continue

                # Generate chunk ID from content hash
                chunk_hash = hashlib.md5(chunk_text.encode()).hexdigest()[:8]
                chunk_id = chunk_hash

                # Check if this chunk already exists in S3
                chunk_exists = False
                try:
                    existing_chunk_response = s3_client.get_object(
                        Bucket=S3_EMBEDDINGS_BUCKET,
                        Key=f"chunks/{chunk_id}.json"
                    )
                    existing_chunk = json.loads(existing_chunk_response['Body'].read().decode('utf-8'))
                    chunk_exists = True

                    # Update chunk metadata (add document reference)
                    if document_id not in existing_chunk.get('usedByDocuments', []):
                        existing_chunk['usedByDocuments'].append(document_id)
                        existing_chunk['referenceCount'] = existing_chunk.get('referenceCount', 0) + 1

                        s3_client.put_object(
                            Bucket=S3_EMBEDDINGS_BUCKET,
                            Key=f"chunks/{chunk_id}.json",
                            Body=json.dumps(existing_chunk),
                            ContentType='application/json'
                        )

                    stats['duplicateChunks'] += 1
                    logger.info(f"  ♻️  Chunk {i+1}/{len(chunks)}: Duplicate (reusing {chunk_id})")

                except s3_client.exceptions.NoSuchKey:
                    # Chunk doesn't exist, create embedding with NVIDIA SageMaker
                    logger.info(f"  🆕 Chunk {i+1}/{len(chunks)}: New, creating embedding with NVIDIA...")

                    # Create embedding with NVIDIA Sentence Transformers
                    response = sagemaker_runtime.invoke_endpoint(
                        EndpointName=EMBEDDINGS_ENDPOINT,
                        ContentType='application/json',
                        Body=json.dumps({
                            "inputs": chunk_text
                        })
                    )

                    response_body = json.loads(response['Body'].read().decode('utf-8'))

                    # Parse embedding from response (format: [[embedding]])
                    if isinstance(response_body, list) and len(response_body) > 0:
                        embedding = response_body[0]
                    else:
                        embedding = response_body

                    if not embedding:
                        logger.error(f"  ✗ Chunk {i+1}: No embedding returned")
                        stats['failedChunks'] += 1
                        continue

                    # Store chunk in S3
                    chunk_data = {
                        'chunkId': chunk_id,
                        'text': chunk_text,
                        'embedding': embedding,
                        'dimensions': len(embedding),
                        'contentHash': chunk_id,
                        'createdAt': datetime.utcnow().isoformat(),
                        'usedByDocuments': [document_id],
                        'referenceCount': 1
                    }

                    s3_client.put_object(
                        Bucket=S3_EMBEDDINGS_BUCKET,
                        Key=f"chunks/{chunk_id}.json",
                        Body=json.dumps(chunk_data),
                        ContentType='application/json'
                    )

                    stats['newChunks'] += 1
                    logger.info(f"  ✓ Chunk {i+1}: Stored as {chunk_id} ({len(embedding)} dimensions)")

                # Add chunk reference to document
                chunk_references.append({
                    'chunkId': chunk_id,
                    'chunkIndex': chunk_index,
                    'isDuplicate': chunk_exists
                })

            except Exception as chunk_error:
                stats['failedChunks'] += 1
                logger.error(f"  ✗ Chunk {i+1}: {str(chunk_error)}", exc_info=True)

        # Calculate statistics
        total_chunks = len(chunks)
        successful_chunks = stats['newChunks'] + stats['duplicateChunks']

        if successful_chunks == 0:
            return {
                'statusCode': 500,
                'headers': headers,
                'body': json.dumps({
                    'error': 'Failed to process any chunks'
                })
            }

        storage_efficiency = (stats['duplicateChunks'] / total_chunks * 100) if total_chunks > 0 else 0

        logger.info(f"📊 Chunk Statistics:")
        logger.info(f"   Total chunks: {total_chunks}")
        logger.info(f"   New chunks: {stats['newChunks']}")
        logger.info(f"   Duplicate chunks: {stats['duplicateChunks']}")
        logger.info(f"   Failed chunks: {stats['failedChunks']}")
        logger.info(f"   Storage efficiency: {storage_efficiency:.1f}% saved by deduplication")

        # If overwriting existing document, clean up old chunk references
        if existing_doc:
            old_chunk_refs = existing_doc.get('chunkReferences', [])
            new_chunk_ids = set([ref['chunkId'] for ref in chunk_references])

            # Decrement reference count for chunks no longer used
            for old_ref in old_chunk_refs:
                old_chunk_id = old_ref['chunkId']
                if old_chunk_id not in new_chunk_ids:
                    try:
                        # Get chunk and decrement reference
                        chunk_response = s3_client.get_object(
                            Bucket=S3_EMBEDDINGS_BUCKET,
                            Key=f"chunks/{old_chunk_id}.json"
                        )
                        chunk_data = json.loads(chunk_response['Body'].read().decode('utf-8'))

                        # Remove document from usedByDocuments
                        if document_id in chunk_data.get('usedByDocuments', []):
                            chunk_data['usedByDocuments'].remove(document_id)
                            chunk_data['referenceCount'] = chunk_data.get('referenceCount', 1) - 1

                            # Delete chunk if no longer referenced
                            if chunk_data['referenceCount'] <= 0:
                                s3_client.delete_object(
                                    Bucket=S3_EMBEDDINGS_BUCKET,
                                    Key=f"chunks/{old_chunk_id}.json"
                                )
                                logger.info(f"   🗑️  Deleted unreferenced chunk: {old_chunk_id}")
                            else:
                                # Update chunk metadata
                                s3_client.put_object(
                                    Bucket=S3_EMBEDDINGS_BUCKET,
                                    Key=f"chunks/{old_chunk_id}.json",
                                    Body=json.dumps(chunk_data),
                                    ContentType='application/json'
                                )
                                logger.info(f"   ⬇️  Decremented reference for chunk: {old_chunk_id}")

                    except Exception as e:
                        logger.error(f"   Error cleaning up chunk {old_chunk_id}: {e}")

        # Prepare document metadata
        upload_timestamp = datetime.utcnow().isoformat()

        metadata = {
            'documentId': document_id,
            'fileName': file_name,
            'uploadedAt': upload_timestamp,
            'totalChunks': total_chunks,
            'chunkReferences': chunk_references,
            'uniqueChunks': stats['newChunks'],
            'duplicateChunks': stats['duplicateChunks'],
            'failedChunks': stats['failedChunks'],
            'storageEfficiency': f"{storage_efficiency:.1f}%",
            'embeddingModel': 'sentence-transformers/all-mpnet-base-v2 (NVIDIA SageMaker)'
        }

        # Save document metadata to S3
        s3_key = f"documents/{document_id}.json"

        logger.info(f"Saving to S3: s3://{S3_EMBEDDINGS_BUCKET}/{s3_key}")

        s3_client.put_object(
            Bucket=S3_EMBEDDINGS_BUCKET,
            Key=s3_key,
            Body=json.dumps(metadata),
            ContentType='application/json',
            Metadata={
                'fileName': file_name,
                'chunksProcessed': str(successful_chunks),
                'uploadedAt': upload_timestamp
            }
        )

        logger.info(f"✓ Successfully saved document metadata to S3")
        logger.info(f"✓ {successful_chunks} chunks processed ({stats['newChunks']} new, {stats['duplicateChunks']} deduplicated)")

        # Determine if this was an overwrite or new upload
        response_message = None
        is_overwrite = existing_doc is not None

        if is_overwrite:
            response_message = f'Updated "{file_name}" - {stats["duplicateChunks"]} chunks deduplicated ({storage_efficiency:.1f}% saved)'
            logger.info(f"Overwrite complete: {file_name}")
        else:
            response_message = f'Uploaded "{file_name}" - {stats["duplicateChunks"]} chunks deduplicated ({storage_efficiency:.1f}% saved)' if stats['duplicateChunks'] > 0 else None

        return {
            'statusCode': 200,
            'headers': headers,
            'body': json.dumps({
                'success': True,
                'documentId': document_id,
                'fileName': file_name,
                'chunksProcessed': successful_chunks,
                'chunksFailed': stats['failedChunks'],
                'newChunks': stats['newChunks'],
                'duplicateChunks': stats['duplicateChunks'],
                'storageEfficiency': f"{storage_efficiency:.1f}%",
                's3Key': s3_key,
                's3Bucket': S3_EMBEDDINGS_BUCKET,
                'overwrite': is_overwrite,
                'message': response_message
            })
        }

    except Exception as e:
        logger.error(f"Error processing document: {str(e)}", exc_info=True)

        return {
            'statusCode': 500,
            'headers': headers,
            'body': json.dumps({
                'error': str(e)
            })
        }
