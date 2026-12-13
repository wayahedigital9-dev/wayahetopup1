#!/usr/bin/env python3
"""
Hapus fungsi Qiospay dari index.ts
"""
import re

with open('src/index.ts', 'r') as f:
    content = f.read()

# Hapus handleQiospayVaCallback function
content = re.sub(r'const handleQiospayVaCallback = async.*?\}\s*\n', '', content, flags=re.DOTALL)

# Hapus handleQiospayCallback function  
content = re.sub(r'const handleQiospayCallback = async.*?\}\s*\n', '', content, flags=re.DOTALL)

# Hapus readQiospayMutasi function
content = re.sub(r'async function readQiospayMutasi.*?\}\s*\n', '', content, flags=re.DOTALL)

# Hapus syncQiospayPayment function
content = re.sub(r'async function syncQiospayPayment.*?\}\s*\n', '', content, flags=re.DOTALL)

with open('src/index.ts', 'w') as f:
    f.write(content)

print("Fungsi dihapus")
