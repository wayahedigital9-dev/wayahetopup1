import re

# ========== UPDATE APIKEYS.TS ==========
with open('src/config/apikeys.ts', 'r') as f:
    content = f.read()

# Hapus dari "// ── 2a. QIOSPAY" sampai dan termasuk baris "};\n" sebelum KLIKQRIS
# Pola: cari comment QIOSPAY sampai VA_BANKS ... };
pattern = r'// ── 2a\. QIOSPAY.*?VA_BANKS.*?\n\};\n\n'
content = re.sub(pattern, '\n', content, flags=re.DOTALL)

with open('src/config/apikeys.ts', 'w') as f:
    f.write(content)

print("✅ apikeys.ts diperbarui")
print(f"QIOSPAY count: {content.count('QIOSPAY')}")
