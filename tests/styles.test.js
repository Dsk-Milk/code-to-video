'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {getStyle,listStyles} = require('../lib/skills');

// 升级前两侧 v0.6.0 实际文件的 SHA-256，包含原署名、前言与全部章节。
const before = {
  "style-01-flat-vector": "ae7fba2812aac78fd900f6980710861dea543610e380021b203a01f64817cf4e",
  "style-02-line-art": "118b9682d3d7388b4e2fa8756682bc6f2cde3a7f2f5d5b4556771ef70e188090",
  "style-03-isometric": "e964c455e89d55f76392bdcfd3f8dec68378b9581b94e90d8461b9e128fb97c2",
  "style-04-3d-render": "f7114c763e48fbeb6f41b9e7381cebd442a7701fe0763166bcd3ceb108b94c9d",
  "style-05-cel-boil": "6e075ceafb4638b3fdf90a0873fd0bc7fe55149ae18acfa8bc144adf0a2ae7e2",
  "style-06-collage": "85f83247579d5bbfb5a5b49bbf8abe36e80a8a061102096012ccf00038aa01c8",
  "style-07-liquid": "0e195a01659a5efe936be7c0f9b3979599ba6c662982ba628ab1fc916e21d6fa",
  "style-08-morph": "d4088fa14e133ce278423db54ffd2974db56c53459259746898d04a97a232ddf",
  "style-09-bauhaus": "19cc858309a5ef5590e5f2cbadfdf222e66031815c5ccbb2df024bd8b322e55c",
  "style-10-synthwave": "82fdeeeec855a081a1de1edcd56a58f75e55e11f109268622fbb38cc226cf5eb",
  "style-12-aurora-glass": "9a1f43b29a7c46a383f82172b40e6d205735b5c765d8e6125742713cea390512",
  "style-16-cyber-op": "28eb816ec73b2ccde41d17f979abff400de01a87395079f49229fed7ee326b0d",
  "style-18-hanazi": "682796236f29870ab59ed4a6847745f82d8721ebbaef2710e89a33fa61593da3",
  "style-19-paperclip": "882b63ed43c4ba7b1522c2e6f7aac9e42a55b8774ec6611e6794a860ccae514b",
  "style-20-pixel": "e5b676cc2f221e96bf28d48b603eb65550c317725460bbd582ea4dd066f023e0",
  "style-22-hud": "104e47ede20535cdc74bc2ae500623aefa7ecee102b99ade0c1be971728523ed",
  "style-23-product-film": "93965e7e26f83c628e188e40ec7891e4e8dc0324f2544355d5f621c7b51bf0b4",
  "style-24-screen-lens": "df72112188cd82261f9c58c67911934123fad38a17801b74c43abc58779dd1e9"
};
test('18 份全文兼容，原理、技法、案例按需分别取得', () => {
  const list = listStyles();
  assert.deepEqual(list.map(x=>x.slug), Object.keys(before));
  for (const {slug,description} of list) {
    const source = fs.readFileSync(path.join(__dirname,'../skills',slug,'full.md'),'utf8');
    assert.equal(createHash('sha256').update(source).digest('hex'), before[slug]);
    const body = source.split('---').slice(2).join('---').trimStart();
    assert.equal(getStyle(slug).content,body);
    assert.equal(getStyle(slug,'full').content,body);
    const parts = ['principles','examples','techniques'].map(section => getStyle(slug,section).content);
    assert.ok(parts.every(s=>s.trim().length>45));
    assert.equal(new Set(parts).size,3);
    assert.doesNotMatch(description + parts[0], /Creative seed|Signature features|SOFT|胶囊|PICO-8|popwise|品牌名|#[0-9a-f]{6}|\d+\s*(?:fps|秒)|原片|落版/i);
    assert.doesNotMatch(parts[1], /# How to work|# Signature features/);
    assert.doesNotMatch(parts[2], /Creative seed|SOFT & Satisfying|胶囊阵列|OUTRUN 1986/);
  }
  assert.throws(()=> getStyle(list[0].slug,'unknown'));
  assert.throws(()=> getStyle(list[0].slug,'__proto__'));
});
