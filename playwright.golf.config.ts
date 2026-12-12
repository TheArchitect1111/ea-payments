import {defineConfig,devices} from '@playwright/test';
export default defineConfig({
 testDir:'./tests',testMatch:'golf-browser.spec.ts',timeout:120000,workers:1,
 use:{baseURL:'http://127.0.0.1:3102',trace:'retain-on-failure'},
 webServer:{command:'npx next dev --hostname 127.0.0.1 --port 3102',url:'http://127.0.0.1:3102/twin-city-kappas/golf',timeout:240000,reuseExistingServer:false,env:{VERCEL_ENV:'preview',EA_NATIVE_GOLF_PUBLIC_ENABLED:'0',EA_NATIVE_EVENTS_PREVIEW:'0',NEXT_TELEMETRY_DISABLED:'1'}},
 projects:[{name:'desktop',use:{...devices['Desktop Chrome'],viewport:{width:1440,height:1000}}},{name:'mobile',use:{...devices['Pixel 7']}}]
});
