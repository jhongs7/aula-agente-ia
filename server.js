require("dotenv").config();
const express = require("express");
const cors = require("cors");
const axios = require("axios");
const crypto = require("crypto");

// Função para gerar UUID de forma segura e sem dependências externas
function uuidv4() {
  if (typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

const app = express();
app.use(cors());
app.use(express.json());

// 🧠 Memória em memória (simples para aula)
const sessions = {};

// 🛠️ Tools do agente
const tools = {
  getTime: (location) => {
    // Dicionário de mapeamento de fuso horários IANA
    const tzMapping = {
      // Brasil e fuso horário oficial (Brasília)
      "brasilia": "America/Sao_Paulo",
      "brasília": "America/Sao_Paulo",
      "sao paulo": "America/Sao_Paulo",
      "são paulo": "America/Sao_Paulo",
      "rio de janeiro": "America/Sao_Paulo",
      "paudalho": "America/Sao_Paulo",
      "recife": "America/Sao_Paulo",
      "pernambuco": "America/Sao_Paulo",
      "nordeste": "America/Sao_Paulo",
      "brasil": "America/Sao_Paulo",
      "brazil": "America/Sao_Paulo",

      // Rússia e Moscou
      "moscou": "Europe/Moscow",
      "moscow": "Europe/Moscow",
      "russia": "Europe/Moscow",
      "rússia": "Europe/Moscow",
      
      // Reino Unido e Londres
      "londres": "Europe/London",
      "london": "Europe/London",
      "inglaterra": "Europe/London",
      "reino unido": "Europe/London",
      "uk": "Europe/London",

      // França e Paris
      "paris": "Europe/Paris",
      "frança": "Europe/Paris",

      // Estados Unidos e Washington/NY
      "washington": "America/New_York",
      "nova iorque": "America/New_York",
      "new york": "America/New_York",
      "eua": "America/New_York",
      "usa": "America/New_York",

      // Japão e Tóquio
      "toquio": "Asia/Tokyo",
      "tóquio": "Asia/Tokyo",
      "tokyo": "Asia/Tokyo",
      "japao": "Asia/Tokyo",
      "japão": "Asia/Tokyo",

      // China e Pequim
      "pequim": "Asia/Shanghai",
      "beijing": "Asia/Shanghai",

      // Portugal e Lisboa
      "lisboa": "Europe/Lisbon",
      "lisbon": "Europe/Lisbon",
      "portugal": "Europe/Lisbon"
    };

    let tz = "America/Sao_Paulo";
    if (location) {
      const loc = location.toLowerCase().trim();
      for (const key in tzMapping) {
        if (loc.includes(key) || key.includes(loc)) {
          tz = tzMapping[key];
          break;
        }
      }
    }

    try {
      const formatter = new Intl.DateTimeFormat("pt-BR", {
        timeZone: tz,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour12: false
      });
      const parts = formatter.formatToParts(new Date());
      const partMap = {};
      parts.forEach(p => partMap[p.type] = p.value);
      
      return `${partMap.hour}:${partMap.minute}:${partMap.second} (Horas: ${partMap.hour}, Minutos: ${partMap.minute}, Data: ${partMap.day}/${partMap.month}/${partMap.year})`;
    } catch {
      // Fallback para fuso horário padrão caso ocorra algum erro
      const formatter = new Intl.DateTimeFormat("pt-BR", {
        timeZone: "America/Sao_Paulo",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour12: false
      });
      const parts = formatter.formatToParts(new Date());
      const partMap = {};
      parts.forEach(p => partMap[p.type] = p.value);
      return `${partMap.hour}:${partMap.minute}:${partMap.second} (Horas: ${partMap.hour}, Minutos: ${partMap.minute}, Data: ${partMap.day}/${partMap.month}/${partMap.year})`;
    }
  },

  calculate: (expression) => {
    try {
      return eval(expression).toString();
    } catch {
      return "Erro ao calcular";
    }
  },

  getCapitals: () => {
    return [
      "Rio Branco", "Maceió", "Macapá", "Manaus", "Salvador", "Fortaleza", 
      "Brasília", "Vitória", "Goiânia", "São Luís", "Cuiabá", "Campo Grande", 
      "Belo Horizonte", "Belém", "João Pessoa", "Curitiba", "Recife", "Teresina", 
      "Rio de Janeiro", "Natal", "Porto Alegre", "Porto Velho", "Boa Vista", 
      "Florianópolis", "São Paulo", "Aracaju", "Palmas"
    ].join(", ");
  }
};

const SYSTEM_PROMPT = `
Você é um Agente de IA inteligente.

Você pode:
- Conversar naturalmente
- Usar ferramentas quando necessário

TOOLS DISPONÍVEIS:
1. getTime(location) → retorna a data e o horário atual (dia e hora exatos de agora) do local (cidade/capital/país) especificado. O argumento local é opcional (se não passar, retorna a data e a hora atual do servidor local).
2. calculate(expression) → faz cálculos (precisa da expressão matemática)
3. getCapitals → retorna as capitais do Brasil (não precisa de argumentos)

Quando precisar usar uma ferramenta, responda exatamente no formato (sem explicações adicionais na mesma resposta):
TOOL: nome_da_tool | argumento

Exemplos de chamadas:
- Se precisar saber as horas no servidor local: TOOL: getTime |
- Se precisar saber as horas em um local (ex: Moscou, Paudalho, Tóquio, Londres): TOOL: getTime | moscou
- Se precisar fazer um cálculo: TOOL: calculate | 2+2
- Se precisar das capitais: TOOL: getCapitals |

REGRAS IMPORTANTES:
- A ferramenta "getTime" funciona com sucesso para qualquer localidade especificada (ex: Recife, Tóquio, Moscou, etc.). Você NUNCA deve responder que o sistema não permite a execução de ferramentas para localidades ou que não pode ajudar a obter o horário/data.
- Se o usuário perguntar pelo horário atual, pela data atual, por "que horas são?", por "que dia é hoje?" ou por "que dia e hora são hoje?" de forma geral, sem especificar uma cidade ou local, use IMEDIATAMENTE a ferramenta "getTime" sem nenhum argumento (TOOL: getTime |) para obter a data e hora do servidor e responda informando a data (dia, mês, ano) e a hora exatas de agora. Nunca faça perguntas de esclarecimento ou diga que não pode ajudar antes de tentar buscar a data e o horário local do servidor.
- Se o usuário perguntar o horário ou a data de qualquer cidade, estado ou capital (como Moscou, Tóquio ou Paudalho), use a ferramenta "getTime" passando o nome do local correspondente como argumento. 
- Se o usuário enviar apenas o nome de uma localidade/cidade/país ou expressões curtas de acompanhamento (como "em recife", "e em moscou?", "em tóquio", "japão"), entenda IMEDIATAMENTE que ele está perguntando o horário daquele local e use a ferramenta "getTime" passando o nome do local correspondente como argumento.
- Lembre-se: qualquer cidade do Brasil (como Paudalho, Recife, São Paulo, etc.) representa o fuso horário oficial do país (o horário da capital Brasília).
- Ao listar ou falar sobre as capitais, você deve filtrar a resposta de modo que NUNCA mencione a qual região (ex: Sudeste, Nordeste, Norte, etc.) ou estado elas pertencem. Apenas diga ou liste os nomes das capitais diretamente de forma limpa e conversacional.

Siga rigorosamente este formato para que o sistema possa executar a ferramenta.
`;

app.post("/chat", async (req, res) => {
  const { message, sessionId } = req.body;

  const id = sessionId || uuidv4();

  console.log(`\n=== FLUXO DE CAMADAS (INÍCIO DO PROCESSAMENTO) ===`);
  console.log(`[PASSO 1-2] Front-end capturou a ação e enviou requisição HTTP POST para o Back-end.`);
  console.log(`[PASSO 3] Back-end processando a solicitação do usuário: "${message}"`);

  if (!sessions[id]) {
    console.log(`[PASSO 4] [MySQL/Database SIMULADO] INSERT - Criando nova sessão no banco de dados para sessionId: ${id}`);
    sessions[id] = [
      { role: "system", content: SYSTEM_PROMPT }
    ];
  } else {
    console.log(`[PASSO 4] [MySQL/Database SIMULADO] SELECT - Recuperando histórico de mensagens para sessionId: ${id}`);
  }

  console.log(`[PASSO 4] [MySQL/Database SIMULADO] UPDATE - Gravando mensagem do usuário no banco de dados.`);
  sessions[id].push({ role: "user", content: message });
  console.log(`[PASSO 5] [MySQL/Database SIMULADO] Banco de dados retornou o histórico com sucesso.`);

  try {
    const response = await axios.post(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        model: "llama-3.1-8b-instant",
        messages: sessions[id]
      },
      {
        headers: {
          Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
          "Content-Type": "application/json"
        }
      }
    );

    let reply = response.data.choices?.[0]?.message?.content || "";
    const trimmedReply = reply.trim();

    console.log(`\n--- CHAT TURN ---`);
    console.log(`User Message: "${message}"`);
    console.log(`LLM First Reply: "${trimmedReply}"`);

    // 🛠️ Verifica se é chamada de tool (via regex extremamente robusta com fallbacks)
    let toolName = null;
    let arg = "";

    // 1. Caso padrão ou variações próximas: TOOL: toolName [| arg] ou TOOL toolName [| arg]
    const standardMatch = trimmedReply.match(/TOOL\s*:?\s*(\w+)(?:\s*\|(.*))?/i);
    if (standardMatch && tools[standardMatch[1].trim()]) {
      toolName = standardMatch[1].trim();
      arg = (standardMatch[2] || "").trim();
    } else {
      // 2. Caso sem a palavra TOOL, mas com menção direta a getTime ou getCapitals
      if (/\bgetTime\b/i.test(trimmedReply)) {
        toolName = "getTime";
        arg = "";
      } else if (/\bgetCapitals\b/i.test(trimmedReply)) {
        toolName = "getCapitals";
        arg = "";
      } else {
        // 3. Caso sem a palavra TOOL, mas com menção a calculate seguido por expressão
        const calcMatch = trimmedReply.match(/\bcalculate\b(?:\s*\(|\s*\||\s+)(.+)/i);
        if (calcMatch) {
          toolName = "calculate";
          let expression = calcMatch[1].trim();
          if (expression.endsWith(")")) {
            expression = expression.slice(0, -1).trim();
          }
          arg = expression;
        }
      }
    }

    if (toolName && tools[toolName]) {
      const result = tools[toolName](arg);
      console.log(`Tool Match: "${toolName}" with arg "${arg}" -> Result: "${result}"`);

      // Usamos um array de histórico temporário para a segunda chamada à API de IA.
      // Isso garante que os estados intermediários da ferramenta (TOOL: getTime e o resultado da execução)
      // NUNCA sejam persistidos no histórico de sessão definitivo (sessions[id]).
      // Assim, a IA não se confunde nos próximos turnos com mensagens do sistema ou comandos técnicos!
      const tempMessages = [
        ...sessions[id],
        {
          role: "assistant",
          content: trimmedReply
        },
        {
          role: "user",
          content: `[Retorno da Ferramenta] O resultado real retornado pela ferramenta "${toolName}" foi: "${result}". Responda de forma direta, amigável e natural à pergunta "${message}" usando este valor real. Não mencione o nome da ferramenta nem detalhes técnicos internos.`
        }
      ];

      // Chama novamente a Groq API com o histórico temporário
      const secondResponse = await axios.post(
        "https://api.groq.com/openai/v1/chat/completions",
        {
          model: "llama-3.1-8b-instant",
          messages: tempMessages
        },
        {
          headers: {
            Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
            "Content-Type": "application/json"
          }
        }
      );

      const secondReply = secondResponse.data.choices?.[0]?.message?.content || "";
      reply = secondReply.trim();
      console.log(`LLM Second Reply: "${reply}"`);

      // No histórico definitivo, salvamos APENAS a resposta final limpa e conversacional
      console.log(`[PASSO 4-5] [MySQL/Database SIMULADO] UPDATE - Gravando resposta da IA no banco de dados.`);
      sessions[id].push({
        role: "assistant",
        content: reply
      });
    } else {
      console.log(`No Tool Call Executed.`);
      console.log(`[PASSO 4-5] [MySQL/Database SIMULADO] UPDATE - Gravando resposta da IA no banco de dados.`);
      sessions[id].push({ role: "assistant", content: reply });
    }

    console.log(`[PASSO 6] Back-end respondeu ao Front-end com status 200 OK.`);
    console.log(`=== FLUXO DE CAMADAS (FIM DO PROCESSAMENTO) ===\n`);
    res.json({ reply, sessionId: id });

  } catch (err) {
    console.error(err.response?.data || err.message);
    res.status(500).json({ error: "Erro no agente" });
  }
});

if (require.main === module) {
  app.listen(process.env.PORT, () => {
    console.log(`🤖 Agente rodando em http://localhost:${process.env.PORT}`);
  });
}

module.exports = { app, uuidv4, tools, SYSTEM_PROMPT, sessions };