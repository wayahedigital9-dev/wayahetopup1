#!/usr/bin/env python3
"""Fix extra brace at line 585"""
with open('src/index.ts', 'r') as f:
    lines = f.readlines()

# Check line 585 (index 584)
print(f"Line 585: {repr(lines[584])}")
print(f"Line 586: {repr(lines[585])}")

# If line 585 is just whitespace + }, remove it
if lines[584].strip() == '}':
    del lines[584]
    print("✅ Line 585 removed")
else:
    print("Line 585 is not just }, skipping")

with open('src/index.ts', 'w') as f:
    f.writelines(lines)
