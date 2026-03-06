function normalize(key) {
    return key.replace(/\(.*\)/g, '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

const testCases = [
    { input: 'name (required)', expected: 'name' },
    { input: 'phone (required)', expected: 'phone' },
    { input: 'Email Address', expected: 'emailaddress' },
    { input: 'FullName', expected: 'fullname' },
    { input: 'Lead Name (mandatory)', expected: 'leadname' },
];

console.log('Testing Normalization Logic:');
testCases.forEach(tc => {
    const result = normalize(tc.input);
    const passed = result === tc.expected;
    console.log(`Input: "${tc.input}" | Expected: "${tc.expected}" | Result: "${result}" | ${passed ? '✅ PASSED' : '❌ FAILED'}`);
});
