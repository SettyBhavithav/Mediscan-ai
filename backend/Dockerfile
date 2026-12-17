# MediScan AI backend for AWS Lambda (container image).
# The AWS Lambda Web Adapter lets the normal FastAPI app run on Lambda unchanged,
# including the streaming chat (response streaming through the Function URL).
FROM public.ecr.aws/docker/library/python:3.11-slim

COPY --from=public.ecr.aws/awsguru/aws-lambda-adapter:0.9.1 /lambda-adapter /opt/extensions/lambda-adapter

ENV PORT=8080 \
    AWS_LWA_PORT=8080 \
    AWS_LWA_INVOKE_MODE=response_stream \
    AWS_LWA_READINESS_CHECK_PATH=/api/health \
    KNEE_ENGINE=onnx \
    PYTHONUNBUFFERED=1

WORKDIR /var/task
COPY requirements-lambda.txt .
# the cache mount keeps downloaded packages between builds (on your laptop only, not inside the image)
RUN --mount=type=cache,target=/root/.cache/pip pip install --retries 10 --timeout 60 -r requirements-lambda.txt

# app code, liver model and the small knee helper file. The 323 MB knee model is NOT in the image:
# it is downloaded from S3 on a cold start (KNEE_ONNX_S3), which keeps the image inside the free storage.
COPY app ./app
COPY artifacts/liver ./artifacts/liver
COPY artifacts/knee/knee_extras.npz ./artifacts/knee/knee_extras.npz

CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080"]
