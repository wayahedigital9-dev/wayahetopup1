// Simulasi urutan eksekusi seperti di dist/index.js (ES modules)
import dns from 'node:dns';
import axios from 'axios';

console.log('1. Set dns result order');
dns.setDefaultResultOrder('ipv4first');
console.log('   dns.getDefaultResultOrder:', dns.getDefaultResultOrder());

console.log('2. Test HTTP request');
try {
    const res = await axios.get('https://api.telegram.org/bot9180898977:AAEpS-kWaH5bD7KftMi5kncSKgghh7ONxSk/getMe', { timeout: 10000 });
    console.log('   Success:', res.data.result.first_name);
} catch (e) {
    console.error('   Error:', e.message.substring(0, 100));
}
