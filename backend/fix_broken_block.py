#!/usr/bin/env python3
with open('src/index.ts', 'r') as f:
    content = f.read()

# Hapus blok yang rusak (settings. tanpa nama property)
old = """        if (settings. !== undefined && typeof settings. === 'string') {
          const val = settings..trim();
          KLIKQRIS_CONFIG.SECRET_KEY = val;
          KLIKQRIS_CONFIG.CALLBACK_SECRET = val;
          if (envContent.includes('QIOSPAY_SECRET_KEY=')) {
            envContent = envContent.replace(/QIOSPAY_SECRET_KEY=.*/, `QIOSPAY_SECRET_KEY=\"${val}\"`);
          } else {
            envContent += `\\nQIOSPAY_SECRET_KEY=\"${val}\"`;
          }
          if (envContent.includes('CALLBACK_SECRET=')) {
            envContent = envContent.replace(/CALLBACK_SECRET=.*/, `CALLBACK_SECRET=\"${val}\"`);
          } else {
            envContent += `\\nCALLBACK_SECRET=\"${val}\"`;
          }
          envUpdated = true;
        }"""

if old in content:
    content = content.replace(old, "")
    print("✅ Blok yang rusak dihapus")
else:
    # Try to find partial match
    print("⚠️  Pattern tidak ditemukan, coba cari partial...")
    # Cari garis pembatas
    lines = content.split('\n')
    new_lines = []
    skip = False
    for i, line in enumerate(lines):
        if 'if (settings.' in line and '!== undefined' in line and 'typeof settings.' in line:
            # Found start of broken block, skip until envUpdated = true;
            skip = True
            print(f"   Start skip di line {i+1}: {line[:50]}")
            continue
        if skip:
            if 'envUpdated = true;' in line:
                skip = False
                print(f"   End skip di line {i+1}")
                continue
            continue
        new_lines.append(line)
    content = '\n'.join(new_lines)
    print("✅ Done")

with open('src/index.ts', 'w') as f:
    f.write(content)
