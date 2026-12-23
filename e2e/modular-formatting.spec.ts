import {test,expect} from '@playwright/test';

test('modular formatting: original style editor, raw values, filtered gradient, independence and persistence',async({page})=>{
    await page.goto('/?mini');
    const grid=page.locator('.pg').first(),other=page.locator('.pg').nth(1);
    await page.getByLabel('Настройки',{exact:true}).check();
    await page.getByLabel('Оформление',{exact:true}).check();
    await grid.getByRole('button',{name:'Настройки',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'Настройки таблицы'});
    await dialog.getByRole('tab',{name:'Оформление',exact:true}).click();
    await dialog.getByLabel('Колонка оформления').selectOption('price');
    await dialog.getByLabel('Формат значения').selectOption('rubles');
    await dialog.getByLabel('Знаков после запятой').selectOption('0');
    await dialog.getByLabel('Цвет фона',{exact:true}).fill('#c4d5ef');
    await dialog.getByRole('button',{name:'+ Правило'}).click();
    await dialog.getByLabel('Вид правила 1').selectOption('scale');
    await dialog.getByLabel('Применить к 1').selectOption('text');
    await dialog.getByRole('button',{name:'Готово'}).click();
    const firstPrice=grid.locator('.vt__row td[aria-colindex="3"]').first();
    await expect(firstPrice).toHaveText('0 ₽');
    await expect(firstPrice).toHaveCSS('color','rgb(220, 38, 38)');
    await expect(firstPrice).toHaveCSS('background-color','rgb(196, 213, 239)');
    await expect(other.locator('.vt__row td[aria-colindex="3"]').first()).toHaveText('0');
    // Sorting and filtering use original numbers, not formatted strings.
    await grid.getByRole('button',{name:'Сортировка: Цена'}).click();
    await grid.getByRole('button',{name:'Сортировка: Цена'}).click();
    await expect(firstPrice).toHaveText('102 ₽');
    await expect(firstPrice).toHaveCSS('color','rgb(22, 163, 74)');
    await grid.getByRole('textbox',{name:'Фильтр: Цена'}).fill('1');
    await expect(firstPrice).toHaveText('102 ₽');
    await expect(firstPrice).toHaveCSS('color','rgb(22, 163, 74)');
    await grid.getByRole('textbox',{name:'Фильтр: Цена'}).fill('17');
    await expect(firstPrice).toHaveText('17 ₽');
    // Equal min/max in the filtered result gives no gradient.
    await expect(firstPrice).not.toHaveClass(/pg__format-text/);
    await page.getByLabel('Копирование').check();
    await page.context().grantPermissions(['clipboard-read','clipboard-write']);
    await firstPrice.click();
    await page.keyboard.press('Control+c');
    await expect.poll(()=>page.evaluate(()=>navigator.clipboard.readText())).toBe('17');
    // Format persists locally, second grid remains independent.
    await page.reload();
    await page.getByLabel('Оформление',{exact:true}).check();
    await expect(firstPrice).toHaveText('0 ₽');
    await page.getByLabel('Диапазон').check();
    await firstPrice.click();
    await expect(firstPrice).toHaveClass(/pg__cell-selected/);
    await expect(firstPrice).not.toHaveCSS('background-color','rgb(196, 213, 239)');
    await page.getByLabel('Контекстное меню').check();
    await grid.getByRole('button',{name:'Сортировка: Цена'}).click({button:'right'});
    await page.getByRole('menuitem',{name:'Оформление',exact:true}).hover();
    await page.getByRole('menuitem',{name:'Сбросить оформление колонки'}).click();
    await expect(firstPrice).toHaveText('0');
    await expect(firstPrice).not.toHaveClass(/pg__format-text/);
});
