#!/bin/bash

# Deploy NVIDIA Llama 3.1 Nemotron Nano 8B to SageMaker (v2)
# NVIDIA + AWS Hackathon 2025 - Strict compliance with required model

set -e

echo "=========================================="
echo "🚀 Deploying NVIDIA Llama 3.1 Nemotron Nano 8B to SageMaker"
echo "=========================================="
echo ""

# Configuration - NVIDIA NEMOTRON MODEL (REQUIRED FOR HACKATHON)
AWS_REGION="us-east-1"
ACCOUNT_ID="396608774889"
MODEL_NAME="nvidia-formsnapper-llama31"
ENDPOINT_NAME="nvidia-formsnapper-llama31-endpoint"
INSTANCE_TYPE="ml.g5.2xlarge"
HUGGINGFACE_MODEL="nvidia/Llama-3.1-Nemotron-Nano-8B-v1"
SAGEMAKER_ROLE="arn:aws:iam::${ACCOUNT_ID}:role/NvidiaFormSnapperSageMakerRole"

# Use Hugging Face TGI Container
HF_CONTAINER="763104351884.dkr.ecr.${AWS_REGION}.amazonaws.com/huggingface-pytorch-tgi-inference:2.1.1-tgi2.0.0-gpu-py310-cu121-ubuntu22.04"

echo "📋 Configuration:"
echo "  Model: $HUGGINGFACE_MODEL ✅ NVIDIA Nemotron (Hackathon Required)"
echo "  Instance: $INSTANCE_TYPE (NVIDIA A10G GPU, 24GB VRAM)"
echo "  Endpoint: $ENDPOINT_NAME"
echo "  Container: Hugging Face TGI 2.1.1"
echo ""
echo "⚠️  HACKATHON COMPLIANCE: This uses the exact required model"
echo "   nvidia/Llama-3.1-Nemotron-Nano-8B-v1 (8B parameters)"
echo ""

# Step 1: Create SageMaker Model
echo "📦 Step 1/3: Creating SageMaker Model..."
aws sagemaker create-model \
    --model-name "$MODEL_NAME" \
    --primary-container "{
        \"Image\": \"$HF_CONTAINER\",
        \"Environment\": {
            \"HF_MODEL_ID\": \"$HUGGINGFACE_MODEL\",
            \"HF_TASK\": \"text-generation\",
            \"MAX_INPUT_LENGTH\": \"2048\",
            \"MAX_TOTAL_TOKENS\": \"4096\",
            \"MAX_BATCH_PREFILL_TOKENS\": \"2048\",
            \"SM_NUM_GPUS\": \"1\"
        }
    }" \
    --execution-role-arn "$SAGEMAKER_ROLE" \
    --region "$AWS_REGION" \
    --output json

echo "✅ Model created: $MODEL_NAME"
echo ""

# Step 2: Create Endpoint Configuration
echo "⚙️  Step 2/3: Creating Endpoint Configuration..."
aws sagemaker create-endpoint-config \
    --endpoint-config-name "${MODEL_NAME}-config" \
    --production-variants "VariantName=AllTraffic,ModelName=${MODEL_NAME},InitialInstanceCount=1,InstanceType=${INSTANCE_TYPE},InitialVariantWeight=1.0" \
    --region "$AWS_REGION" \
    --output json

echo "✅ Endpoint config created"
echo ""

# Step 3: Create Endpoint
echo "🌐 Step 3/3: Creating Endpoint (this takes 10-15 minutes)..."
aws sagemaker create-endpoint \
    --endpoint-name "$ENDPOINT_NAME" \
    --endpoint-config-name "${MODEL_NAME}-config" \
    --region "$AWS_REGION" \
    --output json

echo ""
echo "⏳ Waiting for endpoint to be InService..."
echo "   This will take approximately 10-15 minutes"
echo "   You can check status with:"
echo "   aws sagemaker describe-endpoint --endpoint-name $ENDPOINT_NAME"
echo ""

# Wait for endpoint (optional)
aws sagemaker wait endpoint-in-service \
    --endpoint-name "$ENDPOINT_NAME" \
    --region "$AWS_REGION"

echo ""
echo "=========================================="
echo "✅ Llama Endpoint Deployed!"
echo "=========================================="
echo ""
echo "Endpoint Name: $ENDPOINT_NAME"
echo "Instance Type: $INSTANCE_TYPE"
echo "Status: InService"
echo ""
echo "Test the endpoint:"
echo "aws sagemaker-runtime invoke-endpoint \\"
echo "    --endpoint-name $ENDPOINT_NAME \\"
echo "    --content-type application/json \\"
echo "    --body '{\"inputs\":\"Hello, how are you?\",\"parameters\":{\"max_new_tokens\":100}}' \\"
echo "    /tmp/llama-output.json && cat /tmp/llama-output.json"
echo ""
