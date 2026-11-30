import test from 'node:test';
import assert from 'node:assert/strict';
import {localizeHtml,translate,languages,normalizeLanguage} from '../i18n.mjs';
import {normalizePortfolio,publicPage} from '../portfolio.mjs';
test('English UI dictionary preserves attributes and user portfolio text',()=>{
 const html='<html lang="ru"><button title="Закрыть" data-id="ru">Просмотр</button><a href="/p/a?x=1&amp;y=2">Неизвестный текст</a></html>';
 const en=localizeHtml(html,'en');assert.ok(en.includes('lang="en"'));assert.ok(en.includes('title="Close"'));assert.ok(en.includes('>Preview<'));assert.ok(en.includes('data-id="ru"'));assert.ok(en.includes('x=1&amp;y=2'));assert.equal(localizeHtml(html,'ru'),html);
 assert.equal(translate('unknown','en'),'unknown');
 const profile={slug:'studio',name:'Работы',role:'Designer',bio:'Услуги',theme:'editorial',accent:'rose',acceptLeads:true,cases:[{title:'Отзывы',category:'Design',description:'Контакты',image:''}],services:[],links:[]};
 assert.equal(normalizePortfolio(profile).language,'ru');assert.throws(()=>normalizePortfolio({...profile,language:'bad'}));
 const page=publicPage({...profile,language:'en'});
 assert.ok(page.includes('lang="en"'));assert.ok(page.includes('Selected work'));assert.ok(page.includes('Send enquiry'));assert.ok(page.includes('>Работы<'));assert.ok(page.includes('>Отзывы<'));assert.ok(page.includes('>Контакты<'));assert.ok(page.includes('>Услуги<'));
 assert.ok(publicPage(profile).includes('Избранные работы'));
});

test('all twelve language codes, fallback and portfolio direction',()=>{
 assert.equal(Object.keys(languages).length,12);
 const profile={slug:'studio',name:'Работы',role:'Designer',bio:'Услуги',theme:'editorial',accent:'rose',acceptLeads:true,cases:[],services:[],links:[]};
 for(const [code,info] of Object.entries(languages)){
  assert.equal(normalizeLanguage(code),code);
  assert.doesNotThrow(()=>new Intl.NumberFormat(info.locale,{style:'currency',currency:'EUR'}).format(123.45));
  const html=localizeHtml('<html lang="ru"><button>Войти</button></html>',code);
  assert.ok(html.includes('lang="'+code+'"'));
  if(code!=='ru')assert.ok(!html.includes('>Войти<'));
  const published=publicPage({...profile,language:code});
  assert.ok(published.includes('lang="'+code+'"'));assert.ok(published.includes('>Работы<'));assert.ok(published.includes('>Услуги<'));
  if(code==='ar'){assert.ok(html.includes('dir="rtl"'));assert.ok(published.includes('dir="rtl"'));}
 }
 assert.equal(normalizeLanguage('__proto__'),'ru');assert.equal(translate('Войти','de'),'Anmelden');
 assert.equal(translate('Войти','ja'),'ログイン');assert.equal(translate('Новый заказ','de'),'New order');
 assert.equal(translate('User content','ar'),'User content');
});
