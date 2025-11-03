#!/bin/bash

# Deploy all Lambda functions for NVIDIA FormSnapper
# This script packages and deploys all 6 Lambda functions

set -e  # Exit on error

echo "=========================================="
echo "🚀 Deploying NVIDIA FormSnapper Lambdas"
echo "=========================================="
echo ""

# Configuration
AWS_REGION="us-east-1"
ACCOUNT_ID="396608774889"
LAMBDA_ROLE_ARN="arn:aws:iam::${ACCOUNT_ID}:role/NvidiaFormSnapperLambdaRole"
S3_BUCKET="myformsnapper-embeddings-${ACCOUNT_ID}"
LLAMA_ENDPOINT="nvidia-formsnapper-llama31-endpoint"
EMBEDDINGS_ENDPOINT="nvidia-formsnapper-embeddings-endpoint"

# Get Lambda directory
LAMBDA_DIR="/Users/eimis/Documents/HACKTHONS-2025/AMAZON HACKTHONS/MyFormSnapper nvidia/nvidia-migration/lambda"

echo "📋 Configuration:"
echo "  Account: $ACCOUNT_ID"
echo "  Region: $AWS_REGION"
echo "  Lambda Role: $LAMBDA_ROLE_ARN"
echo "  S3 Bucket: $S3_BUCKET"
echo "  Llama Endpoint: $LLAMA_ENDPOINT"
echo "  Embeddings Endpoint: $EMBEDDINGS_ENDPOINT"
echo ""

# Function to deploy a Lambda
deploy_lambda() {
    local FUNCTION_NAME=$1
    local DIR_NAME=$2
    local TIMEOUT=${3:-60}
    local MEMORY=${4:-512}

    echo "=========================================="
    echo "📦 Deploying: $FUNCTION_NAME"
    echo "=========================================="

    # Create deployment package
    cd "$LAMBDA_DIR/$DIR_NAME"

    # Clean up old zip
    if [ -f function.zip ]; then
        /bin/rm -f function.zip
    fi

    # Create zip with lambda_function.py
    /usr/bin/zip -q function.zip lambda_function.py

    echo "  ✓ Created deployment package: function.zip"

    # Check if function exists
    if aws lambda get-function --function-name "$FUNCTION_NAME" --region "$AWS_REGION" >/dev/null 2>&1; then
        echo "  ✏️  Updating existing function..."

        aws lambda update-function-code \
            --function-name "$FUNCTION_NAME" \
            --zip-file fileb://function.zip \
            --region "$AWS_REGION" \
            --query '{FunctionName:FunctionName, Runtime:Runtime, LastModified:LastModified}' \
            --output json

        # Wait for update to complete
        echo "  ⏳ Waiting for function update to complete..."
        aws lambda wait function-updated \
            --function-name "$FUNCTION_NAME" \
            --region "$AWS_REGION"

        # Update environment variables
        echo "  🔧 Updating environment variables..."
        aws lambda update-function-configuration \
            --function-name "$FUNCTION_NAME" \
            --environment "Variables={AWS_REGION=$AWS_REGION,S3_EMBEDDINGS_BUCKET=$S3_BUCKET,LLAMA_ENDPOINT=$LLAMA_ENDPOINT,EMBEDDINGS_ENDPOINT=$EMBEDDINGS_ENDPOINT}" \
            --region "$AWS_REGION" \
            --query '{FunctionName:FunctionName, Timeout:Timeout, MemorySize:MemorySize}' \
            --output json

        echo "  ✅ Function updated: $FUNCTION_NAME"
    else
        echo "  🆕 Creating new function..."

        aws lambda create-function \
            --function-name "$FUNCTION_NAME" \
            --runtime python3.11 \
            --role "$LAMBDA_ROLE_ARN" \
            --handler lambda_function.lambda_handler \
            --zip-file fileb://function.zip \
            --timeout "$TIMEOUT" \
            --memory-size "$MEMORY" \
            --environment "Variables={AWS_REGION=$AWS_REGION,S3_EMBEDDINGS_BUCKET=$S3_BUCKET,LLAMA_ENDPOINT=$LLAMA_ENDPOINT,EMBEDDINGS_ENDPOINT=$EMBEDDINGS_ENDPOINT}" \
            --region "$AWS_REGION" \
            --query '{FunctionName:FunctionName, Runtime:Runtime, Timeout:Timeout, MemorySize:MemorySize}' \
            --output json

        echo "  ✅ Function created: $FUNCTION_NAME"
    fi

    echo ""
}

# Deploy each function
# deploy_lambda "function-name" "directory-name" timeout memory
deploy_lambda "nvidia-formsnapper-form-analyzer" "form-analyzer" 120 3008
deploy_lambda "nvidia-formsnapper-generate" "generate" 120 1024
deploy_lambda "nvidia-formsnapper-upload-document" "upload-document" 120 1024
deploy_lambda "nvidia-formsnapper-search-embeddings" "search-embeddings" 60 512
deploy_lambda "nvidia-formsnapper-extract-pdf" "extract-pdf" 60 512

echo "=========================================="
echo "✅ All Lambda Functions Deployed!"
echo "=========================================="
echo ""
echo "📋 Deployed Functions:"
echo "  ✓ nvidia-formsnapper-form-analyzer"
echo "  ✓ nvidia-formsnapper-generate"
echo "  ✓ nvidia-formsnapper-upload-document"
echo "  ✓ nvidia-formsnapper-search-embeddings"
echo "  ✓ nvidia-formsnapper-extract-pdf"
echo ""
echo "Next steps:"
echo "1. Create API Gateway"
echo "2. Connect Lambda functions to API Gateway"
echo "3. Update Chrome extension with new API URL"
echo ""
