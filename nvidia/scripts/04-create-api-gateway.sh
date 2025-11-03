#!/bin/bash

# Create API Gateway for NVIDIA FormSnapper
# Connects all Lambda functions to HTTP endpoints

set -e

echo "=========================================="
echo "🌐 Creating API Gateway"
echo "=========================================="
echo ""

# Configuration
AWS_REGION="us-east-1"
ACCOUNT_ID="396608774889"
API_NAME="nvidia-formsnapper-api"

echo "📋 Configuration:"
echo "  API Name: $API_NAME"
echo "  Region: $AWS_REGION"
echo ""

# Step 1: Create REST API
echo "🆕 Step 1/5: Creating REST API..."
API_ID=$(aws apigateway create-rest-api \
    --name "$API_NAME" \
    --description "NVIDIA FormSnapper API - Llama 3.1 + Sentence Transformers on SageMaker" \
    --region "$AWS_REGION" \
    --query 'id' \
    --output text)

echo "✅ API created: $API_ID"
echo ""

# Get root resource ID
ROOT_ID=$(aws apigateway get-resources \
    --rest-api-id "$API_ID" \
    --region "$AWS_REGION" \
    --query 'items[0].id' \
    --output text)

echo "📁 Root resource ID: $ROOT_ID"
echo ""

# Step 2: Create resources and methods for each Lambda
echo "🔗 Step 2/5: Creating API resources and methods..."
echo ""

# Helper function to create resource + method + integration
create_endpoint() {
    local PATH_PART=$1
    local LAMBDA_NAME=$2

    echo "  Creating /$PATH_PART..."

    # Create resource
    RESOURCE_ID=$(aws apigateway create-resource \
        --rest-api-id "$API_ID" \
        --parent-id "$ROOT_ID" \
        --path-part "$PATH_PART" \
        --region "$AWS_REGION" \
        --query 'id' \
        --output text)

    # Create OPTIONS method (for CORS preflight)
    aws apigateway put-method \
        --rest-api-id "$API_ID" \
        --resource-id "$RESOURCE_ID" \
        --http-method OPTIONS \
        --authorization-type NONE \
        --region "$AWS_REGION" >/dev/null

    aws apigateway put-integration \
        --rest-api-id "$API_ID" \
        --resource-id "$RESOURCE_ID" \
        --http-method OPTIONS \
        --type MOCK \
        --request-templates '{"application/json":"{\"statusCode\":200}"}' \
        --region "$AWS_REGION" >/dev/null

    aws apigateway put-method-response \
        --rest-api-id "$API_ID" \
        --resource-id "$RESOURCE_ID" \
        --http-method OPTIONS \
        --status-code 200 \
        --response-parameters '{"method.response.header.Access-Control-Allow-Origin":false,"method.response.header.Access-Control-Allow-Headers":false,"method.response.header.Access-Control-Allow-Methods":false}' \
        --region "$AWS_REGION" >/dev/null

    aws apigateway put-integration-response \
        --rest-api-id "$API_ID" \
        --resource-id "$RESOURCE_ID" \
        --http-method OPTIONS \
        --status-code 200 \
        --response-parameters '{"method.response.header.Access-Control-Allow-Origin":"'"'"'*'"'"'","method.response.header.Access-Control-Allow-Headers":"'"'"'Content-Type,X-Api-Key'"'"'","method.response.header.Access-Control-Allow-Methods":"'"'"'POST,OPTIONS'"'"'"}' \
        --region "$AWS_REGION" >/dev/null

    # Create POST method
    aws apigateway put-method \
        --rest-api-id "$API_ID" \
        --resource-id "$RESOURCE_ID" \
        --http-method POST \
        --authorization-type NONE \
        --region "$AWS_REGION" >/dev/null

    # Create Lambda integration
    LAMBDA_ARN="arn:aws:lambda:$AWS_REGION:$ACCOUNT_ID:function:$LAMBDA_NAME"

    aws apigateway put-integration \
        --rest-api-id "$API_ID" \
        --resource-id "$RESOURCE_ID" \
        --http-method POST \
        --type AWS_PROXY \
        --integration-http-method POST \
        --uri "arn:aws:apigateway:$AWS_REGION:lambda:path/2015-03-31/functions/$LAMBDA_ARN/invocations" \
        --region "$AWS_REGION" >/dev/null

    # Grant API Gateway permission to invoke Lambda
    aws lambda add-permission \
        --function-name "$LAMBDA_NAME" \
        --statement-id "apigateway-invoke-$PATH_PART" \
        --action lambda:InvokeFunction \
        --principal apigateway.amazonaws.com \
        --source-arn "arn:aws:execute-api:$AWS_REGION:$ACCOUNT_ID:$API_ID/*/*/$PATH_PART" \
        --region "$AWS_REGION" >/dev/null 2>&1 || true

    echo "    ✓ Created /$PATH_PART → $LAMBDA_NAME"
}

# Create all endpoints
create_endpoint "analyze-form" "nvidia-formsnapper-form-analyzer"
create_endpoint "generate" "nvidia-formsnapper-generate"
create_endpoint "upload-document" "nvidia-formsnapper-upload-document"
create_endpoint "search" "nvidia-formsnapper-search-embeddings"
create_endpoint "extract-pdf" "nvidia-formsnapper-extract-pdf"

echo ""
echo "✅ All endpoints created"
echo ""

# Step 3: Deploy API
echo "🚀 Step 3/5: Deploying API to 'prod' stage..."
aws apigateway create-deployment \
    --rest-api-id "$API_ID" \
    --stage-name prod \
    --description "NVIDIA FormSnapper production deployment" \
    --region "$AWS_REGION" >/dev/null

echo "✅ API deployed to prod stage"
echo ""

# Step 4: Get API URL
API_URL="https://${API_ID}.execute-api.${AWS_REGION}.amazonaws.com/prod"

echo "=========================================="
echo "✅ API Gateway Created Successfully!"
echo "=========================================="
echo ""
echo "API ID: $API_ID"
echo "API URL: $API_URL"
echo ""
echo "📋 Available Endpoints:"
echo "  POST $API_URL/analyze-form"
echo "  POST $API_URL/generate"
echo "  POST $API_URL/upload-document"
echo "  POST $API_URL/search"
echo "  POST $API_URL/extract-pdf"
echo ""
echo "Next step:"
echo "Update Chrome extension background.js with this API URL:"
echo "  apiBaseUrl: '$API_URL'"
echo ""
