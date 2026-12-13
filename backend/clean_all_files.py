#!/usr/bin/env python3
"""
Bersihkan semua reference Qiospay dari semua file
"""
import re

files_to_clean = [
    'src/services/supabaseService.ts',
    'src/services/ngrok.ts',
    'src/services/paymentRouter.ts',
    'src/config/index.ts',
    'src/config/apikeys.ts',
    'src/utils/qris.ts',
    'src/db/client.ts',
    'src/db/seed.ts',
    'src/index.ts',
]

replacements = [
    # Field references
    ('order.qiospayRefid', 'order.gatewayRefId'),
    ('order.qiospay_refid', 'order.gateway_refid'),
    ('order.qiospayNmid', 'order.gatewayNmid'),
    ('order.qiospay_nmid', 'order.gateway_nmid'),
    ('order.qiospayIssuer', 'order.gatewayIssuer'),
    ('order.qiospay_issuer', 'order.gateway_issuer'),
    ('order.qiospayPaidAt', 'order.gatewayPaidAt'),
    ('order.qiospay_paid_at', 'order.gateway_paid_at'),
    
    # Type/interface references
    ('qiospayEvents', 'gatewayEvents'),
    ('qiospayEvent', 'gatewayEvent'),
    ('qiospayRefid', 'gatewayRefid'),
    ('qiospayNmid', 'gatewayNmid'),
    ('qiospayIssuer', 'gatewayIssuer'),
    ('qiospayPaidAt', 'gatewayPaidAt'),
    
    # String literals
    ("'QIOSPAY'", "'KLIKQRIS'"),
    ('"QIOSPAY"', '"KLIKQRIS"'),
    ('QIOSPAY_CONFIG', 'KLIKQRIS_CONFIG'),
    ('QIOSPAY_CONFIG.MERCHANT_CODE', 'KLIKQRIS_CONFIG.MERCHANT_CODE'),
    ('QIOSPAY_CONFIG.API_KEY', 'KLIKQRIS_CONFIG.API_KEY'),
    ('QIOSPAY_CONFIG.SECRET_KEY', ''),
    ('QIOSPAY_CONFIG.CALLBACK_SECRET', ''),
    ('QIOSPAY_CONFIG.NMID', ''),
    ('QIOSPAY_CONFIG.EXPECTED_NMID', ''),
    ('QIOSPAY_CONFIG.MERCHANT_NAME', 'KLIKQRIS_CONFIG.MERCHANT_NAME'),
    ('QIOSPAY_CONFIG.WEBHOOK_URL', 'KLIKQRIS_CONFIG.WEBHOOK_URL'),
    ('QIOSPAY_CONFIG.QRIS_STRING', 'KLIKQRIS_CONFIG.QRIS_STRING'),
    ('QIOSPAY_CONFIG.QR_STRING', 'KLIKQRIS_CONFIG.QR_STRING'),
    ('QIOSPAY_CONFIG.IS_SANDBOX', 'KLIKQRIS_CONFIG.IS_SANDBOX'),
    ('QIOSPAY_CONFIG.BASE_URL', 'KLIKQRIS_CONFIG.BASE_URL'),
    
    # Env references
    ('process.env.QIOSPAY_MERCHANT_CODE', 'process.env.KLIKQRIS_MERCHANT_ID'),
    ('process.env.QIOSPAY_API_KEY', 'process.env.KLIKQRIS_API_KEY'),
    ('process.env.QIOSPAY_SECRET_KEY', ''),
    ('process.env.QIOSPAY_NMID', ''),
    ('process.env.QIOSPAY_QRIS_STRING', 'process.env.KLIKQRIS_QR_STRING'),
    ('process.env.QIOSPAY_BASE_URL', 'process.env.KLIKQRIS_BASE_URL'),
    ('process.env.QIOSPAY_MERCHANT_NAME', 'process.env.KLIKQRIS_MERCHANT_NAME'),
    ('process.env.QIOSPAY_WEBHOOK_URL', 'process.env.KLIKQRIS_WEBHOOK_URL'),
    
    # Gateway type
    ('ActiveGateway = \'QIOSPAY\'', 'ActiveGateway = \'KLIKQRIS\''),
    ('ActiveGateway = "QIOSPAY"', 'ActiveGateway = "KLIKQRIS"'),
    ("gateway: 'QIOSPAY'", "gateway: 'KLIKQRIS'"),
    ('gateway === \'QIOSPAY\'', 'gateway === \'KLIKQRIS\''),
    ('gateway === "QIOSPAY"', 'gateway === "KLIKQRIS"'),
    
    # Other
    ('isQiospay', 'isKlikqris'),
    ('qiospay_qris', 'klikqris_qris'),
    ('qiospayApiKey', 'klikqrisApiKey'),
    ('qiospaySecretKey', ''),
]

# Lines to remove entirely
remove_patterns = [
    r'qiospayService\.',  # Function calls
    r'QIOSPAY_CONFIG\.(SECRET_KEY|CALLBACK_SECRET|NMID|EXPECTED_NMID)\s*=',
    r'process\.env\.QIOSPAY_(SECRET_KEY|NMID)\s*=',
]

for filepath in files_to_clean:
    try:
        with open(filepath, 'r') as f:
            content = f.read()
        
        original_content = content
        
        # Apply replacements
        for old, new in replacements:
            content = content.replace(old, new)
        
        # Remove lines with remaining qiospayService calls
        lines = content.split('\n')
        new_lines = []
        skip_until = None
        
        for i, line in enumerate(lines):
            if skip_until is not None:
                if i < skip_until:
                    continue
                skip_until = None
            
            # Skip lines with qiospayService calls that can't be replaced
            if re.search(r'qiospayService\.\w+\(', line) and 'KLIKQRIS' not in line:
                # This is a function call we can't replace - skip the whole statement
                if '=' in line or 'await' in line:
                    # Skip to end of statement (semicolon)
                    j = i
                    while j < len(lines) and ';' not in lines[j]:
                        j += 1
                    skip_until = j + 1
                    continue
                else:
                    continue
            
            new_lines.append(line)
        
        content = '\n'.join(new_lines)
        
        # Only write if changed
        if content != original_content:
            with open(filepath, 'w') as f:
                f.write(content)
            print(f"✅ {filepath}")
        else:
            print(f"   {filepath} (tidak ada perubahan)")
            
    except FileNotFoundError:
        print(f"   {filepath} (tidak ada)")
    except Exception as e:
        print(f"   {filepath} - ERROR: {e}")

print("\n✅ Semua file bersih")
