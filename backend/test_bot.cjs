const axios = require('axios');

async function test() {
    const token = '9180898977:AAEpS-kWaH5bD7KftMi5kncSKgghh7ONxSk';
    
    // Test POST seperti yang dilakukan backend
    try {
        const url = `https://api.telegram.org/bot${token}/getMe`;
        console.log('Testing POST to Telegram API...');
        const startTime = Date.now();
        const res = await axios.post(url, {}, { timeout: 15000 });
        console.log('Success! Time:', (Date.now() - startTime) + 'ms');
        console.log('Response:', res.data.ok);
    } catch (e) {
        console.error('Error:', e.message);
        if (e.response) {
            console.error('Status:', e.response.status);
        }
    }
    
    // Test dengan payload (seperti sendMessage)
    try {
        const url = `https://api.telegram.org/bot${token}/sendMessage`;
        const payload = {
            chat_id: 7234040728,
            text: 'Test dari backend'
        };
        console.log('Testing sendMessage...');
        const startTime = Date.now();
        const res = await axios.post(url, payload, { timeout: 15000 });
        console.log('Success! Time:', (Date.now() - startTime) + 'ms');
        console.log('Response:', res.data.ok);
    } catch (e) {
        console.error('Error:', e.message);
    }
}

test();
