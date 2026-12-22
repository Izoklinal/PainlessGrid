import {defineConfig} from '@playwright/test';
export default defineConfig({
    testDir: './e2e', workers: 1, reporter:'list', timeout:30000,
    use: {baseURL:'http://127.0.0.1:4187', viewport: {width:1420,height:840},
        launchOptions:process.env.CHROME_BIN ? {executablePath:process.env.CHROME_BIN,args:['--disable-dev-shm-usage','--disable-gpu']} : {}},
    webServer:{command:'node scripts/demo.mjs',url:'http://127.0.0.1:4187',reuseExistingServer:false}
});
