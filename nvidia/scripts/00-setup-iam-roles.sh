#!/bin/bash

# Setup IAM roles for NVIDIA NIM SageMaker deployment
# Account: 396608774889
# Region: us-east-1

set -e

export AWS_ACCESS_KEY_ID=AKIAVYV5ZULUYWCULZGJ
export AWS_SECRET_ACCESS_KEY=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
export AWS_DEFAULT_REGION=us-east-1
export ACCOUNT_ID=396608774889

echo "=========================================="
echo "Setting up IAM Roles for NVIDIA NIMs"
echo "=========================================="
echo ""

# 1. Create SageMaker Execution Role
echo "📋 Step 1: Creating SageMaker Execution Role..."

SAGEMAKER_ROLE_NAME="NvidiaFormSnapperSageMakerRole"

# Trust policy for SageMaker
/bin/echo '{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Service": "sagemaker.amazonaws.com"
      },
      "Action": "sts:AssumeRole"
    }
  ]
}' > /tmp/sagemaker-trust-policy.json

# Create role if it doesn't exist
if /usr/local/bin/aws iam get-role --role-name $SAGEMAKER_ROLE_NAME 2>/dev/null; then
    echo "✅ Role $SAGEMAKER_ROLE_NAME already exists"
else
    /usr/local/bin/aws iam create-role \
        --role-name $SAGEMAKER_ROLE_NAME \
        --assume-role-policy-document file:///tmp/sagemaker-trust-policy.json \
        --description "SageMaker execution role for NVIDIA NIM endpoints"

    echo "✅ Created role: $SAGEMAKER_ROLE_NAME"
fi

# 2. Attach policies to SageMaker role
echo ""
echo "📋 Step 2: Attaching policies to SageMaker role..."

# Attach AWS managed SageMaker policy
/usr/local/bin/aws iam attach-role-policy \
    --role-name $SAGEMAKER_ROLE_NAME \
    --policy-arn arn:aws:iam::aws:policy/AmazonSageMakerFullAccess 2>/dev/null || echo "Policy already attached"

# Attach S3 access for model artifacts
/usr/local/bin/aws iam attach-role-policy \
    --role-name $SAGEMAKER_ROLE_NAME \
    --policy-arn arn:aws:iam::aws:policy/AmazonS3FullAccess 2>/dev/null || echo "Policy already attached"

# Attach ECR access for NVIDIA containers
/usr/local/bin/aws iam attach-role-policy \
    --role-name $SAGEMAKER_ROLE_NAME \
    --policy-arn arn:aws:iam::aws:policy/AmazonEC2ContainerRegistryReadOnly 2>/dev/null || echo "Policy already attached"

echo "✅ Attached AWS managed policies"

# 3. Create custom policy for CloudWatch Logs
/bin/echo '{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "logs:CreateLogGroup",
        "logs:CreateLogStream",
        "logs:PutLogEvents",
        "logs:DescribeLogStreams"
      ],
      "Resource": "arn:aws:logs:*:*:*"
    }
  ]
}' > /tmp/sagemaker-logs-policy.json

/usr/local/bin/aws iam put-role-policy \
    --role-name $SAGEMAKER_ROLE_NAME \
    --policy-name SageMakerLogsAccess \
    --policy-document file:///tmp/sagemaker-logs-policy.json

echo "✅ Added CloudWatch Logs policy"

# 4. Update Lambda Execution Role with SageMaker invoke permissions
echo ""
echo "📋 Step 3: Updating Lambda role with SageMaker permissions..."

LAMBDA_ROLE_NAME="NvidiaFormSnapperLambdaRole"

# Trust policy for Lambda
/bin/echo '{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Service": "lambda.amazonaws.com"
      },
      "Action": "sts:AssumeRole"
    }
  ]
}' > /tmp/lambda-trust-policy.json

# Create Lambda role if it doesn't exist
if /usr/local/bin/aws iam get-role --role-name $LAMBDA_ROLE_NAME 2>/dev/null; then
    echo "✅ Role $LAMBDA_ROLE_NAME already exists"
else
    /usr/local/bin/aws iam create-role \
        --role-name $LAMBDA_ROLE_NAME \
        --assume-role-policy-document file:///tmp/lambda-trust-policy.json \
        --description "Lambda execution role for NVIDIA FormSnapper"

    echo "✅ Created role: $LAMBDA_ROLE_NAME"
fi

# Attach Lambda basic execution policy
/usr/local/bin/aws iam attach-role-policy \
    --role-name $LAMBDA_ROLE_NAME \
    --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole 2>/dev/null || echo "Policy already attached"

# Create custom policy for SageMaker invocation
/bin/echo '{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "sagemaker:InvokeEndpoint"
      ],
      "Resource": [
        "arn:aws:sagemaker:us-east-1:'${ACCOUNT_ID}':endpoint/nvidia-formsnapper-*"
      ]
    },
    {
      "Effect": "Allow",
      "Action": [
        "s3:GetObject",
        "s3:PutObject",
        "s3:ListBucket"
      ],
      "Resource": [
        "arn:aws:s3:::nvidia-formsnapper-*",
        "arn:aws:s3:::nvidia-formsnapper-*/*",
        "arn:aws:s3:::myformsnapper-*",
        "arn:aws:s3:::myformsnapper-*/*"
      ]
    }
  ]
}' > /tmp/lambda-sagemaker-policy.json

/usr/local/bin/aws iam put-role-policy \
    --role-name $LAMBDA_ROLE_NAME \
    --policy-name SageMakerAndS3Access \
    --policy-document file:///tmp/lambda-sagemaker-policy.json

echo "✅ Added SageMaker invoke and S3 access policies"

# 5. Display role ARNs
echo ""
echo "=========================================="
echo "✅ IAM Setup Complete!"
echo "=========================================="
echo ""
echo "SageMaker Role ARN:"
echo "arn:aws:iam::${ACCOUNT_ID}:role/${SAGEMAKER_ROLE_NAME}"
echo ""
echo "Lambda Role ARN:"
echo "arn:aws:iam::${ACCOUNT_ID}:role/${LAMBDA_ROLE_NAME}"
echo ""
echo "Export these for use in deployment scripts:"
echo "export SAGEMAKER_ROLE_ARN=arn:aws:iam::${ACCOUNT_ID}:role/${SAGEMAKER_ROLE_NAME}"
echo "export LAMBDA_ROLE_ARN=arn:aws:iam::${ACCOUNT_ID}:role/${LAMBDA_ROLE_NAME}"
echo ""
