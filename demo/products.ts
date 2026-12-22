export type Product = {
    id:string; brand:string; category:string; title:string; units:number; profit:number; turnover:number; spend:number;
    price:number; seller:string; children?: Product[];
};
export const brands = ['Север','Нить','Линия','Форма','Лён','Берег'];
const categories = ['Футболки','Брюки','Свитшоты','Рубашки'];
const titles = ['Футболка из хлопка','Брюки прямого кроя','Свитшот с вышивкой','Рубашка оверсайз'];
function product(i:number):Product {
    const units = 15 + i*11%131, price = 1290 + (i*7%25)*100;
    const turnover = units * price, spend = Math.round(turnover*(0.025 + i%14/100));
    const category = Math.floor(i / brands.length + i) % categories.length;
    return { id: String(126048312 + i*29), brand:brands[i%brands.length], title:titles[category],
        category:categories[category], units, price, turnover, profit:Math.round(turnover*(i*17%53-9)/100),
        spend, seller:'Магазин ' + (1+i%3) };
}
export const makeRows = (n:number) => Array.from({length:n}, (_,i) => {
    const row = product(i);
    if (i%10===0) row.children = [1,2].map(j => ({ ...product(i+j), brand:row.brand, category:row.category,
        id:row.id+'-'+j, title:row.title+' · '+(j===1?'S':'M') }));
    return row;
});
