import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sinaWeiboBody } from '@evsir/backend/content/extract';

test('extracts short Weibo post text without including page navigation or publishing metadata', () => {
  const html = '<nav>新浪新闻 财经 体育</nav><article class="article-content"><p>11月25日，广州见！</p><div class="publish-info">发布于 上海</div></article><footer>新浪新闻</footer>';
  const result = sinaWeiboBody(html, 'https://www.sina.cn/news/detail/123.html');
  assert.equal(result?.text, '11月25日，广州见！');
  assert.equal(sinaWeiboBody('<nav>新浪新闻 财经 体育</nav>', 'https://www.sina.cn/news/detail/123.html'), null);
});

test('extracts Weibo image grid once, upgrades Sina images to HTTPS and ignores non-media images', () => {
  const html = `<article class="article-content"><p>带图动态</p><div class="image-grid"><img src="http://wx3.sinaimg.cn/middle/a.jpg"><img data-src="https://wx1.sinaimg.cn/middle/b.jpg"><img src="https://other.example/c.jpg"><img src="http://wx3.sinaimg.cn/middle/a.jpg"></div><div class="publish-info">发布于 上海</div></article>`;
  const result = sinaWeiboBody(html, 'https://www.sina.cn/news/detail/123.html');
  assert.equal(result?.text, '带图动态');
  assert.deepEqual(result?.images.map(image => image.url), ['https://wx3.sinaimg.cn/middle/a.jpg', 'https://wx1.sinaimg.cn/middle/b.jpg']);
  assert.doesNotMatch(result!.html, /<img/);
  const imageOnly = sinaWeiboBody('<article class="article-content"><div class="image-grid"><img src="https://wx3.sinaimg.cn/middle/a.jpg"></div></article>', 'https://www.sina.cn/news/detail/123.html');
  assert.equal(imageOnly?.images.length, 1);
});
