#!/usr/bin/env python3
"""
Hapus sisa catch blocks dari fungsi Qiospay
"""
with open('src/index.ts', 'r') as f:
    content = f.read()

content = content.replace("""  } catch (error: any) {
    console.error('[Qiospay VA Callback Error]:', error.message);
    if (!res.headersSent) {""", "  }")

content = content.replace("""  } catch (error: any) {
    console.error('[Qiospay Callback Handler Error]:', error.message);
    if (!res.headersSent) {""", "  }")

with open('src/index.ts', 'w') as f:
    f.write(content)

print("Sisa catch dihapus")
