import * as params from '@params';

const input = document.getElementById('searchInput');
const results = document.getElementById('searchResults');
const status = document.getElementById('searchStatus');
let fuse;
let timer;

async function initialize() {
    try {
        const response = await fetch('../index.json');
        if (!response.ok) throw new Error(`Search index returned ${response.status}`);
        const data = await response.json();
        if (!Array.isArray(data)) throw new Error('Invalid search index');
        fuse = new Fuse(data, {
            distance: 100,
            threshold: 0.4,
            ignoreLocation: true,
            keys: ['title', 'permalink', 'summary', 'content'],
            ...params.fuseOpts
        });
        input.disabled = false;
        status.textContent = 'Search is ready.';
    } catch (error) {
        console.error('Search unavailable:', error);
        status.textContent = 'Search is unavailable. Please try again later or browse the articles.';
    }
}

input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
        const query = input.value.trim();
        results.replaceChildren();
        if (!query) {
            status.textContent = 'Search is ready.';
            return;
        }
        const matches = fuse.search(query);
        for (const { item } of matches) {
            const li = document.createElement('li');
            const link = document.createElement('a');
            link.href = item.permalink;
            link.textContent = item.title;
            li.appendChild(link);
            results.appendChild(li);
        }
        status.textContent = matches.length ? `${matches.length} results found.` : 'No results found.';
    }, 150);
});

document.getElementById('searchbox').addEventListener('keydown', (event) => {
    const links = [...results.querySelectorAll('a')];
    const index = links.indexOf(document.activeElement);
    if (event.key === 'ArrowDown' && links.length) {
        event.preventDefault();
        (links[index + 1] || links[links.length - 1]).focus();
    } else if (event.key === 'ArrowUp' && index >= 0) {
        event.preventDefault();
        (links[index - 1] || input).focus();
    } else if (event.key === 'Escape') {
        clearTimeout(timer);
        input.value = '';
        results.replaceChildren();
        status.textContent = fuse ? 'Search is ready.' : status.textContent;
        if (!input.disabled) input.focus();
    }
});

initialize();
