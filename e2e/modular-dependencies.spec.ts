import {test,expect} from '@playwright/test';

test('analytics is reachable using settings host only or menu only; demo prevents orphan modules',async({page})=>{
    const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto('/?mini');
    const grid=page.locator('.pg').first();
    // Activating a feature in the demo enables a suitable host explicitly.
    await page.getByLabel('Итоги и группировка',{exact:true}).check();
    await expect(page.getByLabel('Настройки',{exact:true})).toBeChecked();
    await page.getByLabel('Минимальные настройки',{exact:true}).check();
    await grid.getByRole('button',{name:'Настройки',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'Настройки таблицы'});
    await expect(dialog.getByRole('tab',{name:'Таблица',exact:true})).toHaveCount(0);
    await dialog.getByRole('tab',{name:'Итоги и группировка'}).click();
    await dialog.getByLabel('Строка итогов',{exact:true}).check();
    await dialog.getByRole('button',{name:'Готово'}).click();
    await expect(grid.locator('.vt__summary-row')).toBeVisible();
    await page.getByLabel('Контекстное меню',{exact:true}).check();
    await page.getByLabel('Настройки',{exact:true}).uncheck();
    await expect(page.getByLabel('Итоги и группировка',{exact:true})).toBeChecked();
    await expect(grid.getByRole('button',{name:'Настройки',exact:true})).toHaveCount(0);
    await grid.getByRole('button',{name:'Сортировка: Бренд'}).click({button:'right'});
    await page.getByRole('menuitem',{name:'Группа',exact:true}).hover();
    await page.getByRole('menuitemcheckbox',{name:'Группировать по столбцу'}).click();
    await expect(grid.locator('.vt__data-group').first()).toBeVisible();
    await page.getByLabel('Контекстное меню',{exact:true}).uncheck();
    await expect(page.getByLabel('Итоги и группировка',{exact:true})).not.toBeChecked();
    await expect(grid.locator('.vt__summary-row')).toHaveCount(0);
    await page.getByLabel('Оформление',{exact:true}).check();
    await expect(page.getByLabel('Настройки',{exact:true})).toBeChecked();
    await page.getByLabel('Настройки',{exact:true}).uncheck();
    await expect(page.getByLabel('Оформление',{exact:true})).not.toBeChecked();
    expect(errors).toEqual([]);
});

test('headless analytics and formatting work programmatically without UI hosts',async({page})=>{
    await page.goto('/?mini&headless');
    const grid=page.locator('.pg').first();
    await expect(grid.getByRole('button',{name:'Настройки',exact:true})).toHaveCount(0);
    await expect(grid.locator('.vt__row [aria-colindex="3"]').first()).toHaveText('0 ₽');
    await expect(grid.locator('.vt__summary-row [data-dg-column-id=price]')).toHaveText('456 ₽');
});
