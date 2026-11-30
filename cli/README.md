# psykhe

Every major AI model on one key, paid per call, from your terminal. Your wallet, IP address and device never reach the model.

```sh
npx psykhe chat "What is Psyche in Greek myth?"
```

No account to start: free prompts run on the models marked free. For every model, connect a wallet at [psykherh.xyz](https://psykherh.xyz), top up in USDG on Robinhood Chain and make a key in the console.

## Install

```sh
npm i -g psykhe      # or run any command with npx psykhe
```

Node 18 or newer. No dependencies.

## Commands

| Command | What it does |
|---|---|
| `psykhe chat "question"` | One answer, streamed, then a receipt: tokens, cost, what was removed |
| `psykhe chat` | A conversation. Empty line or Ctrl+C to leave |
| `psykhe image "prompt"` | Makes a picture and saves it (`-o file`) |
| `psykhe music "prompt"` | Makes a song and saves it (`-o file`) |
| `psykhe video "prompt"` | Makes a clip and saves it (`-o file`, `-s seconds`) |
| `psykhe models [kind]` | Every model with its price and whether it is open right now |
| `psykhe status` | The engine, live |
| `psykhe free` | Free prompts left on this machine |
| `psykhe privacy` | The exact request the model host would receive, next to what you sent |
| `psykhe key psykhe_...` | Saves your API key to `~/.psykhe/config.json` (readable by you only) |

## Your own AI

Chat can run on a model you run yourself, or on your own key, instead of Psykhe's models. Image, music and video stay on Psykhe.

| Command | What it does |
|---|---|
| `psykhe use ollama` | A model on this computer through Ollama (`lmstudio` for LM Studio) |
| `psykhe use openai --key sk-...` | Your own key (also `openrouter`, `groq`; or set `OPENAI_API_KEY` and friends) |
| `psykhe use http://host:port/v1 [--key ...]` | Any OpenAI-compatible API |
| `psykhe use ... -m <id>` | Pick which of its models answers |
| `psykhe use` | Shows what is in use |
| `psykhe use psykhe` | Back to Psykhe's models |

Add `--psykhe` to any command to run it on Psykhe once. With your own AI, calls go straight from your machine to that address: Psykhe never sees them and bills nothing.

```sh
ollama pull qwen2.5:3b
npx psykhe use ollama
npx psykhe chat "Explain gas fees in two sentences"
```

Options: `-m, --model <id>` picks a model, `--json` prints raw JSON, `--think` lets the model reason first and shows it. Answers stream as formatted text (headings, bold, lists, code) in the Psykhe colours; piped output stays plain. `NO_COLOR=1` turns colour off, `FORCE_COLOR=1` keeps it on.

Environment: `PSYKHE_API_KEY` (instead of `psykhe key`), `PSYKHE_URL` (another server).

## What leaves your machine

On Psykhe's models, the CLI talks only to the Psykhe server. The server strips your wallet, IP address and user agent before the call goes to the model host, which sees one pooled key and your prompt. Prompts and replies are not stored; billing rows are kept 30 days, then deleted. Run `psykhe privacy` to see the outgoing request for yourself.

## In code

The API is OpenAI-compatible, so any OpenAI SDK works:

```python
from openai import OpenAI
client = OpenAI(base_url="https://psykherh.xyz/v1", api_key="psykhe_...")
print(client.chat.completions.create(model="nemotron-3-ultra", messages=[{"role": "user", "content": "Hi"}]).choices[0].message.content)
```

## License

MIT
