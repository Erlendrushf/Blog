# Blog

## Local development

Install Hugo Extended (the CI build uses version 0.169.0), then initialize the
pinned PaperMod theme and start the development server:

```bash
git submodule update --init themes/papermod
hugo server --renderToMemory
```

Open the local URL printed by Hugo. Add `-D` to include draft posts. Rendering
to memory avoids changing the tracked site output in `docs/`.
