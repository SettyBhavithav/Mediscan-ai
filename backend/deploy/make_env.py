"""Builds the Lambda environment-variable file from backend/.env.

The file is written to your TEMP folder (outside the project, never committed) and only holds
the settings the cloud backend needs. Delete it after deploying:  del %TEMP%\\mediscan-env.json
Usage:  python deploy\\make_env.py [frontend-url ...]
"""
import json, os, sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KEEP = ['AZURE_DI_ENDPOINT', 'AZURE_DI_KEY', 'AZURE_OPENAI_ENDPOINT', 'AZURE_OPENAI_KEY', 'AZURE_OPENAI_DEPLOYMENT',
        'AZURE_SPEECH_KEY', 'AZURE_SPEECH_REGION', 'AZURE_SPEECH_VOICE']
env = {}
for line in open(os.path.join(HERE, '.env'), encoding='utf-8'):
    line = line.strip()
    if line and not line.startswith('#') and '=' in line:
        k, v = line.split('=', 1)
        if k.strip() in KEEP and v.strip():
            env[k.strip()] = v.strip().strip('"').strip("'")
env['KNEE_ONNX_S3'] = 's3://mediscan-models-258860033367/knee_hybrid_int8.onnx'
env['CORS_ORIGINS'] = ','.join(['http://localhost:5173'] + sys.argv[1:])
out = os.path.join(os.environ.get('TEMP', '.'), 'mediscan-env.json')
json.dump({'Variables': env}, open(out, 'w'))
print('Wrote', out)
print('Settings included (values hidden):', ', '.join(sorted(env)))
