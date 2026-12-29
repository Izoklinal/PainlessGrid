import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const browser = await chromium.launch(process.env.CHROME_BIN ? {executablePath:process.env.CHROME_BIN} : {});
try {
    const page = await browser.newPage({offline:true});
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', request => {
        if (/^https?:/.test(request.url())) errors.push('External request ' + request.url());
    });
    await page.goto(pathToFileURL(process.argv[2] ?? '.demo/index.html').href);
    await page.locator('.vt__row').first().waitFor();
    assert.ok(await page.locator('.vt__row').count() < 40);
    await page.getByText('Постраничный режим').click();
    await page.locator('.dg__page-nav').getByText(/Всего строк 100\s000/).waitFor();
    await page.getByRole('button',{name:'Далее'}).click();
    await page.getByText('126051212',{exact:true}).waitFor();
    await page.getByText('Локальная таблица').click();
    await page.locator('.vt__row').first().waitFor();
    await page.goto(pathToFileURL(process.argv[2] ?? '.demo/index.html').href+'?mini&modularWorker');
    await page.getByLabel('Web Worker',{exact:true}).getByText(/Строки 1–100 из 250000/).waitFor();
    await page.getByRole('button',{name:'Следующая страница'}).click();
    await page.getByLabel('Web Worker',{exact:true}).getByText(/Строки 101–200 из 250000/).waitFor();
    assert.deepEqual(errors,[]);
    console.log('Offline HTML OK — local table, legacy and modular workers, second page and return.');
} finally {
    await browser.close();
}
