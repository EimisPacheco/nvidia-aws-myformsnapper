#!/bin/bash

# Deploy NVIDIA Llama 3.1 Nemotron Nano 8B to SageMaker
# Uses Hugging Face Text Generation Inference (TGI) container
# NVIDIA + AWS Hackathon 2025 - Strict compliance with required model

set -e

export AWS_ACCESS_KEY_ID=AKIAVYV5ZULUYWCULZGJ
export AWS_SECRET_ACCESS_KEY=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
export AWS_DEFAULT_REGION=us-east-1
export ACCOUNT_ID=396608774889
export SAGEMAKER_ROLE_ARN=arn:aws:iam::396608774889:role/NvidiaFormSnapperSageMakerRole

echo "=========================================="
echo "🚀 Deploying NVIDIA Llama 3.1 Nemotron Nano 8B to SageMaker"
echo "=========================================="
echo ""

# Configuration - NVIDIA NEMOTRON MODEL (REQUIRED FOR HACKATHON)
MODEL_NAME="nvidia-formsnapper-llama31"
ENDPOINT_NAME="nvidia-formsnapper-llama31-endpoint"
INSTANCE_TYPE="ml.g5.2xlarge"
HUGGINGFACE_MODEL="nvidia/Llama-3.1-Nemotron-Nano-8B-v1"

echo "📋 Configuration:"
echo "  Model: ${HUGGINGFACE_MODEL} ✅ NVIDIA Nemotron (Hackathon Required)"
echo "  Instance: ${INSTANCE_TYPE} (NVIDIA A10G GPU, 24GB VRAM)"
echo "  Endpoint: ${ENDPOINT_NAME}"
echo "  Container: Hugging Face TGI 2.1.1"
echo ""
echo "⚠️  HACKATHON COMPLIANCE: This uses the exact required model"
echo "   nvidia/Llama-3.1-Nemotron-Nano-8B-v1 (8B parameters)"
echo ""

# Step 1: Create Model
echo "📦 Step 1/3: Creating SageMaker Model..."

# Hugging Face Deep Learning Container for TGI
HF_CONTAINER="763104351884.dkr.ecr.us-east-1.amazonaws.com/huggingface-pytorch-tgi-inference:2.1.1-tgi2.0.0-gpu-py310-cu121-ubuntu22.04"

# Create model configuration
/usr/local/bin/aws sagemaker create-model \
    --model-name ${MODEL_NAME} \
    --primary-container "{
        \"Image\": \"${HF_CONTAINER}\",
        \"Environment\": {
            \"HF_MODEL_ID\": \"${HUGGINGFACE_MODEL}\",
            \"HF_TASK\": \"text-generation\",
            \"MAX_INPUT_LENGTH\": \"4096\",
            \"MAX_TOTAL_TOKENS\": \"8192\",
            \"SM_NUM_GPUS\": \"1\"
        }
    }" \
    --execution-role-arn ${SAGEMAKER_ROLE_ARN} 2>&1 || echo "Model may already exist"

echo "✅ Model created: ${MODEL_NAME}"
echo ""

# Step 2: Create Endpoint Configuration
echo "⚙️  Step 2/3: Creating Endpoint Configuration..."

/usr/local/bin/aws sagemaker create-endpoint-config \
    --endpoint-config-name ${MODEL_NAME}-config \
    --production-variants "[{
        \"VariantName\": \"AllTraffic\",
        \"ModelName\": \"${MODEL_NAME}\",
        \"InstanceType\": \"${INSTANCE_TYPE}\",
        \"InitialInstanceCount\": 1,
        \"InitialVariantWeight\": 1.0
    }]" 2>&1 || echo "Config may already exist"

echo "✅ Endpoint config created"
echo ""

# Step 3: Create Endpoint
echo "🌐 Step 3/3: Creating Endpoint (this takes 30-40 minutes)..."

/usr/local/bin/aws sagemaker create-endpoint \
    --endpoint-name ${ENDPOINT_NAME} \
    --endpoint-config-name ${MODEL_NAME}-config 2>&1 || echo "Endpoint may already exist"

echo ""
echo "⏳ Waiting for endpoint to be InService..."
echo "   This will take approximately 30-40 minutes"
echo "   You can check status with:"
echo "   aws sagemaker describe-endpoint --endpoint-name ${ENDPOINT_NAME}"
echo ""

# Wait for endpoint (with timeout)
/usr/local/bin/aws sagemaker wait endpoint-in-service \
    --endpoint-name ${ENDPOINT_NAME} || {
    echo "⚠️  Endpoint is still deploying. Check status manually:"
    echo "   aws sagemaker describe-endpoint --endpoint-name ${ENDPOINT_NAME} --query 'EndpointStatus'"
    exit 1
}

echo ""
echo "=========================================="
echo "✅ NVIDIA Llama 3.1 Nemotron Nano 8B Endpoint Deployed!"
echo "=========================================="
echo ""
echo "Model: ${HUGGINGFACE_MODEL}"
echo "Endpoint Name: ${ENDPOINT_NAME}"
echo "Instance Type: ${INSTANCE_TYPE}"
echo "Status: InService"
echo ""
echo "🏆 HACKATHON COMPLIANT: Using exact required NVIDIA model"
echo ""
echo "Test the endpoint:"
echo "/usr/local/bin/aws sagemaker-runtime invoke-endpoint \\"
echo "    --endpoint-name ${ENDPOINT_NAME} \\"
echo "    --content-type application/json \\"
echo "    --body '{\"inputs\":\"Hello, how are you?\",\"parameters\":{\"max_new_tokens\":100}}' \\"
echo "    /tmp/llama-output.json && cat /tmp/llama-output.json"
echo ""
