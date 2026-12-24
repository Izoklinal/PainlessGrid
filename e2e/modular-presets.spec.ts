import {test,expect} from '@playwright/test';

test('presets: save, restore, JSON roundtrip, catalog default and isolation with Mini codecs',async({page})=>{
    await page.goto('/?mini');
    await page.getByLabel('Строки Mini').selectOption('10');
    await page.getByLabel('Пресеты',{exact:true}).check();
    const grid=page.locator('.pg').first(),other=page.locator('.pg').nth(1),dialog=page.getByRole('dialog',{name:'Настройки таблицы'});
    const open=async()=>{await grid.getByRole('button',{name:'Настройки',exact:true}).click();await dialog.getByRole('tab',{name:'Пресеты',exact:true}).click();};
    const filter=grid.getByRole('textbox',{name:'Фильтр: Бренд'});
    await filter.fill('Beta');
    await grid.getByRole('button',{name:'Сортировка: Цена'}).click();
    const resize=grid.getByRole('button',{name:'Ширина: Цена'});
    await resize.press('ArrowRight');
    const width=(await resize.locator('xpath=ancestor::th[1]').boundingBox())!.width;
    await open();
    await dialog.getByLabel('Название пресета').fill('Продажи');
    await dialog.getByRole('button',{name:'Сохранить текущие настройки'}).click();
    await expect(dialog.getByRole('status')).toContainText('Пресет сохранён');
    const download=page.waitForEvent('download');await dialog.getByRole('button',{name:'Скачать JSON'}).click();
    const file=await download;expect(file.suggestedFilename()).toBe('Продажи.json');
    const parts:Buffer[]=[];for await(const part of(await file.createReadStream())!)parts.push(Buffer.from(part));
    const json=JSON.parse(Buffer.concat(parts).toString('utf8'));
    expect(json.sections.find((s:{moduleId:string})=>s.moduleId==='filtering').data).toEqual([['brand','Beta']]);
    expect(json.sections.find((s:{moduleId:string})=>s.moduleId==='sorting').data).toEqual([{columnId:'price',direction:'asc'}]);
    expect(json.sections.find((s:{moduleId:string})=>s.moduleId==='resizing').data).toEqual([['price',width]]);
    await dialog.getByRole('button',{name:'По умолчанию',exact:true}).click();
    await dialog.getByRole('button',{name:'Готово'}).click();
    await filter.fill('Alpha');await grid.getByRole('button',{name:'Сортировка: Цена'}).click();await resize.press('ArrowRight');
    await open();await dialog.getByRole('button',{name:/Продажи.*разд/}).click();
    await dialog.getByRole('button',{name:'Применить пресет'}).click();
    await dialog.getByRole('button',{name:'Готово'}).click();
    await expect(filter).toHaveValue('Beta');
    expect((await resize.locator('xpath=ancestor::th[1]').boundingBox())!.width).toBe(width);
    await expect(other.getByRole('textbox',{name:'Фильтр: Бренд'})).toHaveValue('');
    await page.reload();await page.getByLabel('Строки Mini').selectOption('10');await page.getByLabel('Пресеты',{exact:true}).check();
    await expect(filter).toHaveValue('Beta');
    await open();
    await dialog.getByLabel('Файл пресета').setInputFiles({name:'copy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(json))});
    await expect(dialog.getByText('Продажи · Импорт (ещё не сохранён)',{exact:true})).toBeVisible();
    await dialog.getByRole('button',{name:'Сохранить импортированный'}).click();
    await expect(dialog.locator('.pg__preset-list button')).toHaveCount(2);
    await dialog.getByLabel('Название пресета').fill('Копия');
    await dialog.getByRole('button',{name:'Переименовать'}).click();
    await expect(dialog.locator('.pg__preset-list')).toContainText('Копия');
    await dialog.getByRole('button',{name:'Удалить',exact:true}).click();
    await expect(dialog.locator('.pg__preset-list button')).toHaveCount(1);
});

test('presets: restore all analytic modules, partial and invalid import preflight',async({page})=>{
    await page.route('**/modular-schema.json',route=>route.fulfill({json:{version:1,columns:[{id:'managed:price',label:'Серверная цена',expression:'[price]+1'}]}}));
    await page.goto('/?mini');await page.getByLabel('Строки Mini').selectOption('10');
    for(const name of ['Пресеты','Управление колонками','Расширенные фильтры','Оформление','Итоги и группировка','Серверная схема','Сводная','Графики'])
        await page.getByLabel(name,{exact:true}).check();
    const grid=page.locator('.pg').first(),dialog=page.getByRole('dialog',{name:'Настройки таблицы'});
    await grid.getByRole('button',{name:'Настройки',exact:true}).click();await dialog.getByRole('tab',{name:'Пресеты',exact:true}).click();
    const sections=[
        {moduleId:'sorting',version:1,data:[{columnId:'double',direction:'desc'}]},
        {moduleId:'settings',version:1,data:{version:1,rowHeight:48,rowNumbers:true}},
        {moduleId:'formulas',version:1,data:{version:1,columns:[{id:'double',label:'Двойная цена',expression:'[price]*2'}]}},
        {moduleId:'column-layout',version:1,data:{version:1,order:['double','id','brand','price'],overrides:[{id:'price',width:180}]}},
        {moduleId:'advanced-filtering',version:1,data:{version:1,search:'',filters:[{columnId:'brand',mode:'and',clauses:[],quick:'Beta'}]}},
        {moduleId:'formatting',version:1,data:{version:1,columns:[{columnId:'price',background:'#aabbcc'}]}},
        {moduleId:'analytics',version:1,data:{version:1,showTotals:true,groupBy:['brand'],showGroupTotals:true,collapsed:false,exceptions:[],groupTotalOverrides:[],aggregates:[]}},
        {moduleId:'pivot',version:1,data:{version:1,row:'brand',column:'date',value:'price',aggregate:'sum',showRowTotals:true,showColumnTotals:true,sortBy:'',direction:'asc'}},
        {moduleId:'charts',version:1,data:{version:1,source:'filtered',type:'bar',direction:'columns',labelId:'id',valueIds:['price'],legend:true,colors:{}}},
        {moduleId:'unavailable',version:3,data:null}
    ];
    const raw={version:1,id:'all',name:'Аналитика',sections};
    const load=async(value:unknown)=>dialog.getByLabel('Файл пресета').setInputFiles({name:'all.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))});
    // A malformed late section must not modify earlier table/formula state.
    await load({...raw,sections:[...sections.slice(0,4),{moduleId:'advanced-filtering',version:1,data:{version:1,search:42,filters:[]}}]});
    await dialog.getByRole('button',{name:'Применить пресет'}).click();
    await expect(dialog.getByRole('alert')).toContainText('advanced-filtering');
    await dialog.getByRole('tab',{name:'Таблица',exact:true}).click();
    await expect(dialog.getByLabel('Высота строки')).toHaveValue('32');
    await dialog.getByRole('tab',{name:'Пресеты',exact:true}).click();
    await load(raw);
    await expect(dialog.getByText('Аналитика · Импорт (ещё не сохранён)',{exact:true})).toBeVisible();
    await dialog.getByRole('button',{name:'Применить пресет'}).click();
    await expect(dialog.getByRole('status')).toContainText('Применено разделов: 9');
    await expect(dialog.getByRole('status')).toContainText('unavailable');
    await dialog.getByRole('tab',{name:'Таблица',exact:true}).click();await expect(dialog.getByLabel('Высота строки')).toHaveValue('48');
    await dialog.getByRole('tab',{name:'Графики',exact:true}).click();await expect(dialog.getByLabel('Тип графика')).toHaveValue('bar');
    await expect(dialog.getByRole('img',{name:'График данных'})).toBeVisible();
    await dialog.getByRole('tab',{name:'Сводная',exact:true}).click();await expect(dialog.getByRole('table',{name:'Сводная таблица'})).toBeVisible();
    await dialog.getByRole('button',{name:'Готово'}).click();
    await expect(grid.getByRole('textbox',{name:'Быстрый фильтр: Бренд'})).toHaveValue('Beta');
    await expect(grid.locator('.vt__summary-row [data-dg-column-id=price]')).toHaveText('219');
    await expect(grid.getByRole('button',{name:'Сортировка: Двойная цена'})).toBeVisible();
    // Saving only the sort section must not capture other settings.
    await grid.getByRole('button',{name:'Настройки',exact:true}).click();await dialog.getByRole('tab',{name:'Пресеты',exact:true}).click();
    await dialog.getByLabel('Название пресета').fill('Полный');
    await dialog.getByRole('button',{name:'Сохранить текущие настройки'}).click();
    const download=page.waitForEvent('download');await dialog.getByRole('button',{name:'Скачать JSON'}).click();
    const file=await download,parts:Buffer[]=[];for await(const part of(await file.createReadStream())!)parts.push(Buffer.from(part));
    const exported=JSON.parse(Buffer.concat(parts).toString('utf8'));
    expect(exported.sections.find((s:{moduleId:string})=>s.moduleId==='formulas').data.columns.map((c:{id:string})=>c.id)).toEqual(['double']);
    expect(exported.sections.find((s:{moduleId:string})=>s.moduleId==='advanced-filtering').data.filters[0].quick).toBe('Beta');
    const checkboxes=dialog.locator('.pg__preset-sections input[type=checkbox]');
    for(const cb of await checkboxes.all())await cb.uncheck();
    await dialog.locator('.pg__preset-sections').getByLabel('Сортировка',{exact:true}).check();
    await dialog.getByLabel('Название пресета').fill('Только сортировка');await dialog.getByRole('button',{name:'Сохранить текущие настройки'}).click();
    await expect(dialog.locator('.pg__preset-detail li')).toHaveCount(1);
});

test('presets: headless host API, controlled catalog and controlled module with read-only skip',async({page})=>{
    await page.goto('/?mini&presetApi');
    const filter=page.getByRole('textbox',{name:'Быстрый фильтр: Бренд'});
    await expect(filter).toHaveValue('Beta');
    await expect(page.getByLabel('Результат API')).toContainText('readOnly');
    await expect(page.getByRole('button',{name:'Настройки',exact:true})).toHaveCount(0);
    await filter.fill('Alpha');
    await page.getByRole('button',{name:'Сохранить через API'}).click();
    await expect(page.getByLabel('Каталог API')).toHaveText('2');
    await page.getByRole('button',{name:'Применить через API'}).click();
    await expect(filter).toHaveValue('Beta');
    await expect(page.getByLabel('Результат API')).toContainText('advanced-filtering');
});
