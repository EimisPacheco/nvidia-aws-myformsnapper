#!/usr/bin/env python3
"""
Setup API Gateway for NVIDIA FormSnapper
Creates all resources and integrates with Lambda functions
"""

import boto3
import json
import time

# Configuration
API_ID = "j2d8qmeqc6"
ROOT_ID = "d43a7dhsv7"
AWS_REGION = "us-east-1"
ACCOUNT_ID = "396608774889"

# Initialize clients
apigateway = boto3.client('apigateway', region_name=AWS_REGION)
lambda_client = boto3.client('lambda', region_name=AWS_REGION)

# Define endpoints
ENDPOINTS = [
    {"path": "analyze-form", "lambda": "nvidia-formsnapper-form-analyzer"},
    {"path": "generate", "lambda": "nvidia-formsnapper-generate"},
    {"path": "upload-document", "lambda": "nvidia-formsnapper-upload-document"},
    {"path": "search", "lambda": "nvidia-formsnapper-search-embeddings"},
    {"path": "extract-pdf", "lambda": "nvidia-formsnapper-extract-pdf"},
]

print("=" * 50)
print("🌐 Setting Up API Gateway")
print("=" * 50)
print(f"\nAPI ID: {API_ID}")
print(f"Root ID: {ROOT_ID}\n")

for endpoint in ENDPOINTS:
    path = endpoint["path"]
    lambda_name = endpoint["lambda"]

    print(f"Creating /{path}...")

    try:
        # Create resource
        resource = apigateway.create_resource(
            restApiId=API_ID,
            parentId=ROOT_ID,
            pathPart=path
        )
        resource_id = resource['id']
        print(f"  ✓ Resource created: {resource_id}")

        # Create POST method
        apigateway.put_method(
            restApiId=API_ID,
            resourceId=resource_id,
            httpMethod='POST',
            authorizationType='NONE',
            apiKeyRequired=False
        )
        print(f"  ✓ POST method created")

        # Create Lambda integration
        lambda_arn = f"arn:aws:lambda:{AWS_REGION}:{ACCOUNT_ID}:function:{lambda_name}"
        integration_uri = f"arn:aws:apigateway:{AWS_REGION}:lambda:path/2015-03-31/functions/{lambda_arn}/invocations"

        apigateway.put_integration(
            restApiId=API_ID,
            resourceId=resource_id,
            httpMethod='POST',
            type='AWS_PROXY',
            integrationHttpMethod='POST',
            uri=integration_uri
        )
        print(f"  ✓ Lambda integration created")

        # Grant API Gateway permission to invoke Lambda
        try:
            lambda_client.add_permission(
                FunctionName=lambda_name,
                StatementId=f'apigateway-invoke-{path}',
                Action='lambda:InvokeFunction',
                Principal='apigateway.amazonaws.com',
                SourceArn=f"arn:aws:execute-api:{AWS_REGION}:{ACCOUNT_ID}:{API_ID}/*/*/{path}"
            )
            print(f"  ✓ Lambda permission granted")
        except lambda_client.exceptions.ResourceConflictException:
            print(f"  ✓ Lambda permission already exists")

        # Create OPTIONS method for CORS
        apigateway.put_method(
            restApiId=API_ID,
            resourceId=resource_id,
            httpMethod='OPTIONS',
            authorizationType='NONE'
        )

        apigateway.put_integration(
            restApiId=API_ID,
            resourceId=resource_id,
            httpMethod='OPTIONS',
            type='MOCK',
            requestTemplates={
                'application/json': '{"statusCode": 200}'
            }
        )

        apigateway.put_method_response(
            restApiId=API_ID,
            resourceId=resource_id,
            httpMethod='OPTIONS',
            statusCode='200',
            responseParameters={
                'method.response.header.Access-Control-Allow-Origin': False,
                'method.response.header.Access-Control-Allow-Headers': False,
                'method.response.header.Access-Control-Allow-Methods': False
            }
        )

        apigateway.put_integration_response(
            restApiId=API_ID,
            resourceId=resource_id,
            httpMethod='OPTIONS',
            statusCode='200',
            responseParameters={
                'method.response.header.Access-Control-Allow-Origin': "'*'",
                'method.response.header.Access-Control-Allow-Headers': "'Content-Type,X-Api-Key'",
                'method.response.header.Access-Control-Allow-Methods': "'POST,OPTIONS'"
            }
        )
        print(f"  ✓ CORS configured")
        print(f"  ✅ /{path} → {lambda_name}\n")

    except Exception as e:
        print(f"  ✗ Error: {str(e)}\n")
        continue

# Deploy API
print("\n🚀 Deploying API to 'prod' stage...")
try:
    apigateway.create_deployment(
        restApiId=API_ID,
        stageName='prod',
        description='NVIDIA FormSnapper production deployment'
    )
    print("✅ API deployed to prod stage\n")
except Exception as e:
    print(f"✗ Deployment error: {str(e)}\n")

# Print final URL
api_url = f"https://{API_ID}.execute-api.{AWS_REGION}.amazonaws.com/prod"

print("=" * 50)
print("✅ API Gateway Setup Complete!")
print("=" * 50)
print(f"\nAPI URL: {api_url}")
print("\n📋 Available Endpoints:")
for endpoint in ENDPOINTS:
    print(f"  POST {api_url}/{endpoint['path']}")
print("\n" + "=" * 50)
print("\nNext step:")
print(f"Update Chrome extension background.js with:")
print(f"  apiBaseUrl: '{api_url}'")
print("=" * 50)
