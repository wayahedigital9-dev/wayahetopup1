#!/usr/bin/env python3
"""
Hapus handler functions dan routes Qiospay dari index.ts
"""
import re

with open('src/index.ts', 'r') as f:
    content = f.read()

# === HAPUS HANDLER FUNCTIONS ===

# 1. handleQiospayVaCallback
# Cari dari definisi fungsi hingga penutup fungsi
va_callback_pattern = r'//.Endpoint Virtual Account Qiospay.*?\nconst handleQiospayVaCallback = async.*?\}\s*;\s*\n'
content = re.sub(va_callback_pattern, '', content, flags=re.DOTALL)

# 2. handleQiospayCallback  
callback_pattern = r'//.Callback / Webhook Receiver Endpoint.*?\nconst handleQiospayCallback = async.*?\}\s*;\s*\n'
content = re.sub(callback_pattern, '', content, flags=re.DOTALL)

# === HAPUS ROUTE REGISTRATIONS ===

# Route untuk handleQiospayVaCallback
routes_va = [
    r"app\.get\('/api/webhook/qiospay-va'.*\n",
    r"app\.post\('/api/webhook/qiospay-va'.*\n",
    r"app\.post\('/api/webhook/callback_secret/qiospay-va'.*\n",
    r"app\.post\('/api/webhook/callback_scret/qiospay-va'.*\n",
]
for route in routes_va:
    content = re.sub(route, '', content)

# Route untuk handleQiospayCallback
routes_cb = [
    r"app\.post\('/webhook/:secret/qiospay'.*\n",
    r"app\.post\('/webhook/callback_scret/qiospay'.*\n",
    r"app\.post\('/webhook/callback_secret/qiospay'.*\n",
    r"app\.post\('/webhook/qiospay'.*\n",
    r"app\.post\('/api/webhook/:secret/qiospay'.*\n",
    r"app\.post\('/api/webhook/callback_scret/qiospay'.*\n",
    r"app\.post\('/api/webhook/callback_secret/qiospay'.*\n",
    r"app\.post\('/api/webhooks/qiospay/:key'.*\n",
    r"app\.post\('/api/webhooks/qiospay'.*\n",
    r"app\.post\('/api/callback/qiospay'.*\n",
    r"app\.get\('/webhook/:secret/qiospay'.*\n",
    r"app\.get\('/webhook/callback_scret/qiospay'.*\n",
    r"app\.get\('/webhook/callback_secret/qiospay'.*\n",
    r"app\.get\('/webhook/qiospay'.*\n",
    r"app\.get\('/api/webhook/:secret/qiospay'.*\n",
    r"app\.get\('/api/webhook/callback_scret/qiospay'.*\n",
    r"app\.get\('/api/webhook/callback_secret/qiospay'.*\n",
]
for route in routes_cb:
    content = re.sub(route, '', content)

# === HAPUS Fungsi Lain ===
content = re.sub(r'async function readQiospayMutasi.*?\}\s*\n', '', content, flags=re.DOTALL)
content = re.sub(r'async function syncQiospayPayment.*?\}\s*\n', '', content, flags=re.DOTALL)

# === HAPUS ROUTE山姆 ===
content = re.sub(r"app\.get\('/api/qiospay/mutasi'.*\n", '', content)
content = re.sub(r"app\.get\('/api/admin/qiospay/mutasi'.*\n", '', content)
content = re.sub(r"app\.get\('/api/payment/qiospay/health'.*\n", '', content)
content = re.sub(r"app\.post\('/api/qiospay/sync'.*\n", '', content)

with open('src/index.ts', 'w') as f:
    f.write(content)

print(f"Selesai - QIOSPAY: {content.count('QIOSPAY')}, qiospay: {content.lower().count('qiospay')}")
