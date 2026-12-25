'use strict';
const form = document.getElementById('search-form');
form.addEventListener('submit', event => {
  event.preventDefault();
  const status = document.getElementById('search-status');
  const results = document.getElementById('search-results');
  results.replaceChildren();
  try {
    const query = document.getElementById('term').value.trim().toLowerCase();
    if (!query) { status.textContent='请输入关键词。'; return; }
    const hits = publicExperiences.filter(item => [item.company,item.role,item.duration,item.description,...(item.highlights || [])].join(' ').toLowerCase().includes(query));
    status.textContent = hits.length ? '找到 '+hits.length+' 条公开记录。' : '公开履历中暂无匹配资料。';
    for (const entry of hits) {
      const article=document.createElement('article'), heading=document.createElement('h2'), evidence=document.createElement('p');
      article.className='story'; heading.textContent=[entry.company,entry.role].filter(Boolean).join(' · ');
      evidence.textContent=[entry.duration,entry.description,...(entry.highlights || [])].filter(Boolean).join(' · ');
      article.append(heading,evidence); results.append(article);
    }
  } catch (error) { status.textContent='请通过网站预览服务查看履历分身。'; }
});
form.hidden = false;
