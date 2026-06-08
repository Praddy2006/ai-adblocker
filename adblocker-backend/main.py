from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import joblib
import json
import numpy as np
import re
import tldextract
from urllib.parse import urlparse

model = joblib.load('ad_classifier.joblib')
with open('feature_columns.json') as f:
    FEATURE_COLS = json.load(f)

print(f'Model loaded with {len(FEATURE_COLS)} features')

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

class ClassifyRequest(BaseModel):
    url: str

class ReportRequest(BaseModel):
    url: str
    is_ad: bool

AD_DOMAIN_KEYWORDS = [
    'ad', 'ads', 'advert', 'adservice', 'adserver', 'adtech',
    'track', 'tracker', 'tracking', 'pixel', 'beacon',
    'analytics', 'telemetry', 'metric', 'stats',
    'click', 'impression', 'banner', 'promo', 'sponsor',
    'syndication', 'doubleclick', 'adsystem', 'pagead',
    'retarget', 'segment', 'conversion', 'attribution'
]

AD_PATH_KEYWORDS = [
    '/ads/', '/ad/', '/adv/', '/banner/', '/sponsor/',
    '/track/', '/pixel/', '/beacon/', '/click/', '/imp/',
    '/analytics/', '/collect/', '/ping/', '/log/', '/event/',
    '/conversion/', '/retarget/', '/attribution/'
]

def extract_features(url: str) -> dict:
    try:
        if not url.startswith('http'):
            url = 'https://' + url
        parsed    = urlparse(url)
        extracted = tldextract.extract(url)
        domain    = extracted.domain.lower()
        subdomain = extracted.subdomain.lower()
        path      = parsed.path.lower()
        query     = parsed.query.lower()
        full_url  = url.lower()
        domain_has_ad_keyword = int(any(kw in domain or kw in subdomain for kw in AD_DOMAIN_KEYWORDS))
        subdomain_count = len(subdomain.split('.')) if subdomain else 0
        domain_length   = len(domain)
        vowels     = sum(1 for c in domain if c in 'aeiou')
        consonants = sum(1 for c in domain if c.isalpha() and c not in 'aeiou')
        is_random_looking = int(consonants > 0 and vowels / max(consonants, 1) < 0.3)
        path_has_ad_keyword = int(any(kw in path for kw in AD_PATH_KEYWORDS))
        is_pixel = int(bool(re.search(r'1x1|pixel\.(gif|png)|track\.(gif|png)', full_url)))
        url_length          = min(len(url), 500)
        query_length        = min(len(query), 300)
        query_param_count   = min(len(query.split('&')) if query else 0, 20)
        has_random_id       = int(bool(re.search(r'[a-f0-9]{8,}', full_url)))
        has_utm             = int('utm_' in query)
        has_tracking_params = int(any(p in query for p in ['click_id', 'ad_id', 'campaign', 'placement', 'creative', 'affiliate']))
        is_image  = int(bool(re.search(r'\.(gif|png|jpg|jpeg|webp|svg)(\?|$)', path)))
        is_script = int(bool(re.search(r'\.js(\?|$)', path)))
        is_json   = int(bool(re.search(r'\.json(\?|$)', path)))
        path_depth       = min(len([p for p in path.split('/') if p]), 10)
        numeric_segments = sum(1 for p in path.split('/') if p.isdigit())
        return {
            'domain_has_ad_keyword': domain_has_ad_keyword,
            'subdomain_count': subdomain_count,
            'domain_length': domain_length,
            'is_random_looking': is_random_looking,
            'path_has_ad_keyword': path_has_ad_keyword,
            'is_pixel': is_pixel,
            'url_length': url_length,
            'query_length': query_length,
            'query_param_count': query_param_count,
            'has_random_id': has_random_id,
            'has_utm': has_utm,
            'has_tracking_params': has_tracking_params,
            'is_image': is_image,
            'is_script': is_script,
            'is_json': is_json,
            'path_depth': path_depth,
            'numeric_segments': numeric_segments,
        }
    except Exception as e:
        print(f'Feature extraction error: {e}')
        return {k: 0 for k in FEATURE_COLS}

@app.get('/')
def root():
    return {'status': 'Ad blocker AI backend running'}

@app.post('/classify')
def classify(req: ClassifyRequest):
    features   = extract_features(req.url)
    X          = np.array([[features.get(col, 0) for col in FEATURE_COLS]])
    confidence = model.predict_proba(X)[0][1]
    is_ad      = bool(confidence > 0.90)
    print(f'{"AD" if is_ad else "OK"} ({confidence:.2f}) {req.url[:60]}')
    return {'isAd': is_ad, 'confidence': round(float(confidence), 3), 'url': req.url}

@app.post('/report')
def report(req: ReportRequest):
    import csv, os
    file_exists = os.path.exists('reported_examples.csv')
    with open('reported_examples.csv', 'a', newline='') as f:
        writer = csv.writer(f)
        if not file_exists:
            writer.writerow(['url', 'is_ad'])
        writer.writerow([req.url, int(req.is_ad)])
    return {'status': 'saved', 'url': req.url, 'is_ad': req.is_ad}

@app.get('/stats')
def stats():
    import os
    reported = 0
    if os.path.exists('reported_examples.csv'):
        with open('reported_examples.csv') as f:
            reported = sum(1 for _ in f) - 1
    return {'model_features': len(FEATURE_COLS), 'reported_examples': reported, 'threshold': 0.80}
