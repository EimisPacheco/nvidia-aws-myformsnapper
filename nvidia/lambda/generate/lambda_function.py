"""
MyFormSnapper - Text Generation Lambda Function (NVIDIA Version)
Uses NVIDIA Llama 3.1 on SageMaker to generate answers from context
"""

import json
import os
import boto3
import logging
import time
from botocore.config import Config

# Configure logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Configure boto3 with custom retry settings
retry_config = Config(
    retries={
        'max_attempts': 8,
        'mode': 'adaptive'
    },
    read_timeout=60,
    connect_timeout=10
)

# Initialize SageMaker client with retry config
sagemaker_runtime = boto3.client(
    'sagemaker-runtime',
    region_name='us-east-1',
    config=retry_config
)

# SageMaker endpoint name
LLAMA_ENDPOINT = os.environ.get('LLAMA_ENDPOINT', 'nvidia-formsnapper-llama31-endpoint')

def lambda_handler(event, context):
    """
    Generate answer using NVIDIA Llama 3.1 on SageMaker

    Expected input:
    {
        "query": "user question",
        "context": "relevant context from knowledge base"
    }

    Returns:
    {
        "answer": "generated answer"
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
        context = body.get('context', '')

        if not query:
            return {
                'statusCode': 400,
                'headers': headers,
                'body': json.dumps({
                    'error': 'Missing required field: query'
                })
            }

        logger.info(f"Generating answer for query: {query[:100]}... (NVIDIA Llama 3.1)")

        # Create prompt
        prompt = f"""You are a helpful assistant answering questions based on the provided context.

Context:
{context}

Question: {query}

Please provide a clear, concise answer based only on the context provided. If the context doesn't contain enough information to answer the question, say so.

Answer:"""

        # Call NVIDIA Llama 3.1 on SageMaker with manual retry logic for throttling
        max_retries = 5
        base_delay = 1  # Start with 1 second

        for attempt in range(max_retries):
            try:
                logger.info(f"Calling Llama 3.1 (attempt {attempt + 1}/{max_retries})...")

                response = sagemaker_runtime.invoke_endpoint(
                    EndpointName=LLAMA_ENDPOINT,
                    ContentType='application/json',
                    Body=json.dumps({
                        "inputs": prompt,
                        "parameters": {
                            "max_new_tokens": 500,
                            "temperature": 0.7,
                            "top_p": 0.9,
                            "do_sample": True
                        }
                    })
                )

                # Parse response from Hugging Face TGI format
                response_body = json.loads(response['Body'].read().decode('utf-8'))

                # TGI returns a list with one item containing "generated_text"
                if isinstance(response_body, list) and len(response_body) > 0:
                    answer = response_body[0].get('generated_text', '')
                else:
                    answer = response_body.get('generated_text', '')

                logger.info(f"✓ Answer generated successfully (length: {len(answer)} chars)")
                break  # Success, exit retry loop

            except Exception as sagemaker_error:
                error_str = str(sagemaker_error)

                # Check if it's a throttling error
                if 'ServiceUnavailable' in error_str or 'ThrottlingException' in error_str or 'TooManyRequests' in error_str:
                    if attempt < max_retries - 1:
                        # Exponential backoff with jitter
                        delay = (base_delay * (2 ** attempt)) + (time.time() % 1)
                        logger.warning(f"Throttled by SageMaker. Retrying in {delay:.2f} seconds... (attempt {attempt + 1}/{max_retries})")
                        time.sleep(delay)
                        continue
                    else:
                        logger.error(f"Max retries reached. SageMaker still throttling.")
                        raise Exception(f"SageMaker service is currently overloaded. Please try again in a few moments. (Too many requests)")
                else:
                    # Non-throttling error, raise immediately
                    raise

        return {
            'statusCode': 200,
            'headers': headers,
            'body': json.dumps({
                'answer': answer
            })
        }

    except Exception as e:
        logger.error(f"Error generating answer: {str(e)}", exc_info=True)

        return {
            'statusCode': 500,
            'headers': headers,
            'body': json.dumps({
                'error': str(e)
            })
        }
