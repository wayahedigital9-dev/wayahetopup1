const dns = require('dns');
const dnsPromises = dns.promises;
const https = require('https');
const axios = require('axios');

// Buat custom agent yang pakai IPv4 only
const agent = new https.Agent({
    // Tidak ada opsi langsung untuk IPv4 only di Agent
    // Tapi kita bisa coba set DNS di sini
});

async function test() {
    console.log('Test 1: Axios tanpa agent');
    try {
        const res = await axios.get('https://api.telegram.org/bot9180898977:AAEpS-kWaH5bD7KftMi5kncSKgghh7ONxSk/getMe', { timeout: 10000 });
        console.log('Success:', res.data.result.first_name);
    } catch (e) {
        console.error('Error:', e.message.substring(0, 80));
    }
    
    console.log('');
    console.log('Test 2: Axios dengan custom agent');
    try {
        const res = await axios.get('https://api.telegram.org/bot9180898977:AAEpS-kWaH5bD7KftMi5kncSKgghh7ONxSk/getMe', { 
            timeout: 10000,
            httpsAgent: agent
        });
        console.log('Success:', res.data.result.first_name);
    } catch (e) {
        console.error('Error:', e.message.substring(0, 80));
    }
}

test();
