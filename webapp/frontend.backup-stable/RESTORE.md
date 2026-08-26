# Restaurar esta versão (pré-imersão Oscar)

```bash
cd "/home/abyss/Downloads/BRASIL MAPAS v1.0/webapp"
rsync -a --delete --exclude node_modules frontend.backup-stable/ frontend/
cd frontend && npm install && npm run build
# depois rsync dist pro VPS
```

Ou peça: "volta pro backup estável"
