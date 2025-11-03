"""
MyFormSnapper - Embedding Search Lambda Function (NVIDIA Version)
Searches S3 for relevant document chunks using cosine similarity
Uses NVIDIA Sentence Transformers on SageMaker for embeddings
"""

import json
import os
import boto3
import logging
import math

# Configure logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Initialize AWS clients
sagemaker_runtime = boto3.client('sagemaker-runtime', region_name='us-east-1')
s3_client = boto3.client('s3', region_name='us-east-1')

# Environment variables
EMBEDDINGS_ENDPOINT = os.environ.get('EMBEDDINGS_ENDPOINT', 'nvidia-formsnapper-embeddings-endpoint')
S3_EMBEDDINGS_BUCKET = os.environ.get('S3_EMBEDDINGS_BUCKET')

def cosine_similarity(vec1, vec2):
    """Calculate cosine similarity between two vectors"""
    dot_product = sum(a * b for a, b in zip(vec1, vec2))
    magnitude1 = math.sqrt(sum(a * a for a in vec1))
    magnitude2 = math.sqrt(sum(b * b for b in vec2))

    if magnitude1 == 0 or magnitude2 == 0:
        return 0.0

    return dot_product / (magnitude1 * magnitude2)

def lambda_handler(event, context):
    """
    Search for relevant document chunks

    Expected input:
    {
        "query": "user question",
        "topK": 3  // optional, defaults to 3
    }

    Returns:
    {
        "success": true,
        "chunks": [
            {
                "text": "chunk text",
                "fileName": "document.pdf",
                "similarity": 0.85,
                "documentId": "doc_abc123"
            }
        ]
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

        query = body.get('query', '')
        top_k = body.get('topK', 3)

        if not query:
            return {
                'statusCode': 400,
                'headers': headers,
                'body': json.dumps({
                    'error': 'Missing required field: query'
                })
            }

        logger.info(f"Searching for: {query[:100]}...")

        # Step 1: Create embedding for the query using NVIDIA SageMaker endpoint
        logger.info("Creating query embedding with NVIDIA embeddings...")
        response = sagemaker_runtime.invoke_endpoint(
            EndpointName=EMBEDDINGS_ENDPOINT,
            ContentType='application/json',
            Body=json.dumps({
                "inputs": query
            })
        )

        response_body = json.loads(response['Body'].read().decode('utf-8'))

        # Parse embedding from response (format: [[embedding]])
        if isinstance(response_body, list) and len(response_body) > 0:
            query_embedding = response_body[0]
        else:
            query_embedding = response_body

        logger.info(f"✓ Query embedding created ({len(query_embedding)} dimensions)")

        # Step 2: List all documents in S3 (new structure: documents/)
        logger.info(f"Loading documents from s3://{S3_EMBEDDINGS_BUCKET}/documents/")

        paginator = s3_client.get_paginator('list_objects_v2')

        # First, try new structure (documents/)
        unique_chunk_ids = set()
        document_count = 0
        doc_chunk_map = {}  # Maps chunk_id to list of (fileName, documentId)

        try:
            pages = paginator.paginate(
                Bucket=S3_EMBEDDINGS_BUCKET,
                Prefix='documents/'
            )

            # Step 3: Collect unique chunk IDs from all documents
            for page in pages:
                for obj in page.get('Contents', []):
                    s3_key = obj['Key']

                    # Skip folder markers
                    if s3_key.endswith('/') or s3_key.endswith('.keep'):
                        continue

                    document_count += 1
                    logger.info(f"  Loading document {document_count}: {s3_key}")

                    try:
                        # Download document metadata
                        response = s3_client.get_object(
                            Bucket=S3_EMBEDDINGS_BUCKET,
                            Key=s3_key
                        )

                        doc_data = json.loads(response['Body'].read().decode('utf-8'))
                        file_name = doc_data.get('fileName', 'Unknown')
                        doc_id = doc_data.get('documentId', '')

                        # Collect chunk IDs from this document
                        for chunk_ref in doc_data.get('chunkReferences', []):
                            chunk_id = chunk_ref['chunkId']
                            unique_chunk_ids.add(chunk_id)

                            # Track which documents use this chunk
                            if chunk_id not in doc_chunk_map:
                                doc_chunk_map[chunk_id] = []
                            doc_chunk_map[chunk_id].append({
                                'fileName': file_name,
                                'documentId': doc_id
                            })

                    except Exception as doc_error:
                        logger.error(f"  Error loading {s3_key}: {str(doc_error)}")
                        continue

            logger.info(f"✓ Found {document_count} documents with {len(unique_chunk_ids)} unique chunks")

        except Exception as e:
            logger.info(f"No documents/ folder found, trying old structure (embeddings/)")

            # Fallback to old structure for backward compatibility
            pages = paginator.paginate(
                Bucket=S3_EMBEDDINGS_BUCKET,
                Prefix='embeddings/'
            )

            doc_chunk_map = {}

            for page in pages:
                for obj in page.get('Contents', []):
                    s3_key = obj['Key']
                    if s3_key.endswith('/') or s3_key.endswith('.keep'):
                        continue

                    document_count += 1
                    try:
                        response = s3_client.get_object(
                            Bucket=S3_EMBEDDINGS_BUCKET,
                            Key=s3_key
                        )
                        doc_data = json.loads(response['Body'].read().decode('utf-8'))

                        # Old structure has chunks embedded in document
                        for chunk in doc_data.get('chunks', []):
                            # Create pseudo chunk_id from content hash
                            import hashlib
                            chunk_text = chunk.get('text', '')
                            chunk_id = hashlib.md5(chunk_text.encode()).hexdigest()[:8]
                            unique_chunk_ids.add(chunk_id)

                            if chunk_id not in doc_chunk_map:
                                doc_chunk_map[chunk_id] = []
                            doc_chunk_map[chunk_id].append({
                                'fileName': doc_data.get('fileName', 'Unknown'),
                                'documentId': doc_data.get('documentId', ''),
                                'chunk': chunk  # Store full chunk for old structure
                            })
                    except Exception as doc_error:
                        logger.error(f"  Error loading {s3_key}: {str(doc_error)}")
                        continue

        # Step 4: Load unique chunks and calculate similarity
        all_chunks = []
        chunks_loaded = 0

        for chunk_id in unique_chunk_ids:
            try:
                # Try to get chunk from chunks/ folder (new structure)
                try:
                    response = s3_client.get_object(
                        Bucket=S3_EMBEDDINGS_BUCKET,
                        Key=f"chunks/{chunk_id}.json"
                    )
                    chunk_data = json.loads(response['Body'].read().decode('utf-8'))
                    chunk_embedding = chunk_data.get('embedding', [])
                    chunk_text = chunk_data.get('text', '')
                    chunks_loaded += 1

                except s3_client.exceptions.NoSuchKey:
                    # Old structure fallback: chunk data is in doc_chunk_map
                    if chunk_id in doc_chunk_map and 'chunk' in doc_chunk_map[chunk_id][0]:
                        chunk = doc_chunk_map[chunk_id][0]['chunk']
                        chunk_embedding = chunk.get('embedding', [])
                        chunk_text = chunk.get('text', '')
                    else:
                        logger.warning(f"  Chunk {chunk_id} not found in S3")
                        continue

                if chunk_embedding and chunk_text:
                    similarity = cosine_similarity(query_embedding, chunk_embedding)

                    # Add result for each document that uses this chunk
                    for doc_info in doc_chunk_map[chunk_id]:
                        all_chunks.append({
                            'text': chunk_text,
                            'fileName': doc_info['fileName'],
                            'documentId': doc_info['documentId'],
                            'chunkId': chunk_id,
                            'similarity': similarity
                        })

            except Exception as chunk_error:
                logger.error(f"  Error loading chunk {chunk_id}: {str(chunk_error)}")
                continue

        logger.info(f"✓ Loaded {chunks_loaded} unique chunks (deduplicated)")
        logger.info(f"✓ Generated {len(all_chunks)} search results (chunks × documents)")

        if not all_chunks:
            logger.info("No documents found in S3")
            return {
                'statusCode': 200,
                'headers': headers,
                'body': json.dumps({
                    'success': True,
                    'chunks': [],
                    'message': 'No documents found. Please upload documents first.'
                })
            }

        # Step 4: Sort by similarity and get top K
        all_chunks.sort(key=lambda x: x['similarity'], reverse=True)
        top_chunks = all_chunks[:top_k]

        logger.info(f"✓ Found {len(all_chunks)} total chunks, returning top {len(top_chunks)}")
        for i, chunk in enumerate(top_chunks):
            logger.info(f"  {i+1}. {chunk['fileName']} (similarity: {chunk['similarity']:.3f})")

        return {
            'statusCode': 200,
            'headers': headers,
            'body': json.dumps({
                'success': True,
                'chunks': top_chunks,
                'totalDocuments': document_count,
                'totalChunksSearched': len(all_chunks)
            })
        }

    except Exception as e:
        logger.error(f"Error searching embeddings: {str(e)}", exc_info=True)

        return {
            'statusCode': 500,
            'headers': headers,
            'body': json.dumps({
                'error': str(e)
            })
        }
