# JS Sandbox Bypass Exercises

Hub por niveles con **13 ejercicios de sandbox bypass en Node.js** (de prototype-chain a vm hardening), servidos todos desde un único puerto.

## Requisitos

- Node.js 18+ (probado con Node 22)
- npm

## Uso (en cualquier PC)

```bash
git clone <tu-repo>
cd JS_Sandbox_Bypass_Exercises
./autorun.sh
```

Abre **http://localhost:8080**, elige un nivel y se creará bajo demanda.

- Puerto configurable: `PORT=9090 ./autorun.sh`
- El script instala automáticamente las dependencias de los ejercicios que las necesitan (`esprima`, `acorn`) la primera vez.
- Sin `autorun.sh`: `npm start` (mismo efecto).

## Cómo funciona

- `server.js` sirve la interfaz (`index.html`) y la API de estado (`/api/status`).
- `proxy.js` enruta `/level/N/` hacia el ejercicio interno (`127.0.0.1:300N`) reescribiendo en el HTML las rutas absolutas (`action="/evaluate"`, `fetch('/eval')`, `href="/"`).
- **Spawn bajo demanda**: un ejercicio solo tiene puerto mientras su nivel está abierto; al reiniciar el hub se apagan.
- En el navegador solo se usa el8080.

## Niveles

| # | Carpeta | Tema |
|---|---------|------|
| 01 | ejercicio_prototype1 | Prototype Chain Navigation |
| 02 | ejercicio_function_constructor | Globals saneados por shadowing |
| 03 | ejercicio_simple_eval | eval() directo → RCE |
| 04 | ejercicio_keyword_blocklist | Filtro de substrings |
| 05 | ejercicio_regex_filter | Regex anti-concatenación |
| 06 | ejercicio_AST_Filtering | Filtro por AST (acorn) |
| 07 | ejercicio_type_confusion | Type confusion en sanitize() |
| 08 | ejercicio_vm_runInNewContext_empty | vm.runInNewContext({}) |
| 09 | ejercicio_vm_null_prototype | Contexto null-prototype |
| 10 | ejercicio_vm_restricted_globals | Globals restringidos (HARD) |
| 11 | ejercicio_CVE_2017_16226 | static-eval 0.2.4 |
| 12 | ejercicio_anonymous_function | FunctionExpression → new Function |
| 13 | ejercicio_desestructuracion | static-eval 2.x ObjectPattern |

## Subir a GitHub

El repositorio es **esta misma carpeta**. Solo se excluye `node_modules/` (ya está en `.gitignore`):

```bash
cd JS_Sandbox_Bypass_Exercises
git init
git add .
git commit -m "JS Sandbox Bypass Exercises: hub + 13 niveles"
git remote add origin <url-del-repo>
git push -u origin main
```

En el otro PC: `git clone` + `./autorun.sh` y listo (los `node_modules` se regeneran con npm).
