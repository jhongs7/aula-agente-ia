const { describe, it, expect, vi } = globalThis;
const request = require("supertest");
const { app, uuidv4, tools, SYSTEM_PROMPT, sessions } = require("./server");

// --- TESTES UNITÁRIOS ---
describe("Testes Unitários - Funções Auxiliares e Tools", () => {

  describe("Função uuidv4", () => {
    it("deve gerar um UUID no formato string válido", () => {
      const uuid = uuidv4();
      expect(uuid).toBeTypeOf("string");
      expect(uuid.length).toBe(36);
      // Regex para validar formato UUIDv4
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      expect(uuidRegex.test(uuid)).toBe(true);
    });

    it("deve gerar UUIDs únicos em chamadas consecutivas", () => {
      const uuid1 = uuidv4();
      const uuid2 = uuidv4();
      expect(uuid1).not.toBe(uuid2);
    });
  });

  describe("Tool - getTime", () => {
    it("deve retornar o horário atual formatado em string", () => {
      const time = tools.getTime();
      expect(time).toBeTypeOf("string");
      expect(time.length).toBeGreaterThan(0);
      expect(time).toContain(":");
    });

    it("deve retornar o horário para uma cidade específica como Moscou (Cenário de Timezone)", () => {
      const timeMoscow = tools.getTime("moscou");
      expect(timeMoscow).toBeTypeOf("string");
      expect(timeMoscow.length).toBeGreaterThan(0);
    });

    it("deve retornar o horário para uma cidade secundária brasileira mapeando para fuso de Brasília (Cenário de Timezone)", () => {
      const timePaudalho = tools.getTime("paudalho");
      expect(timePaudalho).toBeTypeOf("string");
      expect(timePaudalho.length).toBeGreaterThan(0);
    });
  });

  describe("Tool - calculate", () => {
    it("deve calcular uma expressão matemática simples corretamente (Cenário Positivo)", () => {
      const result = tools.calculate("2 + 2");
      expect(result).toBe("4");
    });

    it("deve calcular expressões complexas respeitando precedência (Cenário Positivo)", () => {
      const result = tools.calculate("10 * 5 - 2");
      expect(result).toBe("48");
    });

    it("deve retornar mensagem de erro para expressões inválidas (Cenário Negativo)", () => {
      const result = tools.calculate("2 + abc");
      expect(result).toBe("Erro ao calcular");
    });

    it("deve retornar mensagem de erro para expressões vazias ou com sintaxe errada (Cenário Negativo)", () => {
      const result = tools.calculate(" / 5");
      expect(result).toBe("Erro ao calcular");
    });
  });

  describe("Tool - getCapitals", () => {
    it("deve retornar a lista de capitais do Brasil formatada em string", () => {
      const capitals = tools.getCapitals();
      expect(capitals).toBeTypeOf("string");
      expect(capitals).toContain("Brasília");
      expect(capitals).toContain("São Paulo");
      expect(capitals).toContain("Rio de Janeiro");
    });
  });
});

// --- TESTES DE INTEGRAÇÃO ---
describe("Testes de Integração - Rotas Express e Fluxo da API", () => {

  describe("POST /chat", () => {

    it("deve criar uma nova sessão caso sessionId não seja enviado", async () => {
      // Mock do axios para evitar bater na Groq API real nos testes unitários/integração
      const axios = require("axios");
      vi.spyOn(axios, "post").mockResolvedValue({
        data: {
          choices: [
            {
              message: {
                content: "Olá! Como posso ajudar você hoje?"
              }
            }
          ]
        }
      });

      const response = await request(app)
        .post("/chat")
        .send({ message: "Olá, agente!" });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty("reply");
      expect(response.body).toHaveProperty("sessionId");
      expect(response.body.sessionId).toBeTypeOf("string");
      expect(response.body.reply).toBe("Olá! Como posso ajudar você hoje?");
    });

    it("deve reutilizar a sessão existente quando o sessionId é fornecido", async () => {
      const customSessionId = "session-123456";

      const response = await request(app)
        .post("/chat")
        .send({ message: "Segunda mensagem", sessionId: customSessionId });

      expect(response.status).toBe(200);
      expect(response.body.sessionId).toBe(customSessionId);
      expect(sessions[customSessionId]).toBeDefined();
      expect(sessions[customSessionId].length).toBeGreaterThan(2); // System + User + Agent + User
    });

    it("deve retornar erro 500 caso o serviço Groq falhe ou chaves de API estejam ausentes (Cenário Negativo)", async () => {
      const axios = require("axios");
      vi.spyOn(axios, "post").mockRejectedValue(new Error("Groq API Error"));

      const response = await request(app)
        .post("/chat")
        .send({ message: "Disparar erro" });

      expect(response.status).toBe(500);
      expect(response.body).toHaveProperty("error");
      expect(response.body.error).toBe("Erro no agente");
    });

    it("deve reconhecer e executar tool call precedida por texto conversacional (Cenário de Parser Robusto)", async () => {
      const axios = require("axios");
      vi.spyOn(axios, "post")
        .mockResolvedValueOnce({
          data: {
            choices: [
              {
                message: {
                  content: "Eu posso verificar o horário atual para você. TOOL: getTime |"
                }
              }
            ]
          }
        })
        .mockResolvedValueOnce({
          data: {
            choices: [
              {
                message: {
                  content: "O horário atual é 10:30:00."
                }
              }
            ]
          }
        });

      const response = await request(app)
        .post("/chat")
        .send({ message: "Que horas são?" });

      expect(response.status).toBe(200);
      expect(response.body.reply).toBe("O horário atual é 10:30:00.");
    });

    it("deve reconhecer e executar tool call com espaçamento flexível e casing (Cenário de Parser Robusto)", async () => {
      const axios = require("axios");
      vi.spyOn(axios, "post")
        .mockResolvedValueOnce({
          data: {
            choices: [
              {
                message: {
                  content: "Calculando... tool : calculate | 7 * 6"
                }
              }
            ]
          }
        })
        .mockResolvedValueOnce({
          data: {
            choices: [
              {
                message: {
                  content: "O resultado é 42."
                }
              }
            ]
          }
        });

      const response = await request(app)
        .post("/chat")
        .send({ message: "Quanto é 7 vezes 6?" });

      expect(response.status).toBe(200);
      expect(response.body.reply).toBe("O resultado é 42.");
    });

    it("deve reconhecer e executar tool call sem o caractere pipe de argumento (Cenário de Parser Robusto)", async () => {
      const axios = require("axios");
      vi.spyOn(axios, "post")
        .mockResolvedValueOnce({
          data: {
            choices: [
              {
                message: {
                  content: "Posso verificar o horário atual para você. TOOL: getTime"
                }
              }
            ]
          }
        })
        .mockResolvedValueOnce({
          data: {
            choices: [
              {
                message: {
                  content: "Agora são 15:45:00."
                }
              }
            ]
          }
        });

      const response = await request(app)
        .post("/chat")
        .send({ message: "que horas sao?" });

      expect(response.status).toBe(200);
      expect(response.body.reply).toBe("Agora são 15:45:00.");
    });

    it("deve reconhecer e executar getTime mesmo sem o prefixo TOOL (Cenário de Extrema Robustez)", async () => {
      const axios = require("axios");
      vi.spyOn(axios, "post")
        .mockResolvedValueOnce({
          data: {
            choices: [
              {
                message: {
                  content: "Vou verificar o horário atual. getTime"
                }
              }
            ]
          }
        })
        .mockResolvedValueOnce({
          data: {
            choices: [
              {
                message: {
                  content: "O relógio marca 12:00:00."
                }
              }
            ]
          }
        });

      const response = await request(app)
        .post("/chat")
        .send({ message: "que horas sao?" });

      expect(response.status).toBe(200);
      expect(response.body.reply).toBe("O relógio marca 12:00:00.");
    });

    it("deve reconhecer e executar calculate mesmo sem o prefixo TOOL (Cenário de Extrema Robustez)", async () => {
      const axios = require("axios");
      vi.spyOn(axios, "post")
        .mockResolvedValueOnce({
          data: {
            choices: [
              {
                message: {
                  content: "Calculando... calculate 100 * 5"
                }
              }
            ]
          }
        })
        .mockResolvedValueOnce({
          data: {
            choices: [
              {
                message: {
                  content: "O produto de 100 e 5 é 500."
                }
              }
            ]
          }
        });

      const response = await request(app)
        .post("/chat")
        .send({ message: "quanto é 100 * 5?" });

      expect(response.status).toBe(200);
      expect(response.body.reply).toBe("O produto de 100 e 5 é 500.");
    });

    it("deve reconhecer e executar getCapitals e retornar a resposta conversacional (Cenário de Integração getCapitals)", async () => {
      const axios = require("axios");
      vi.spyOn(axios, "post")
        .mockResolvedValueOnce({
          data: {
            choices: [
              {
                message: {
                  content: "Vou verificar as capitais. TOOL: getCapitals |"
                }
              }
            ]
          }
        })
        .mockResolvedValueOnce({
          data: {
            choices: [
              {
                message: {
                  content: "Aqui estão as capitais: São Paulo, Rio de Janeiro, Brasília, Belo Horizonte..."
                }
              }
            ]
          }
        });

      const response = await request(app)
        .post("/chat")
        .send({ message: "quais são as capitais?" });

      expect(response.status).toBe(200);
      expect(response.body.reply).toBe("Aqui estão as capitais: São Paulo, Rio de Janeiro, Brasília, Belo Horizonte...");
    });

    it("deve reconhecer e executar getTime com argumento de localidade específico (Cenário de Integração timezone)", async () => {
      const axios = require("axios");
      vi.spyOn(axios, "post")
        .mockResolvedValueOnce({
          data: {
            choices: [
              {
                message: {
                  content: "Vou consultar o horário de Paudalho. TOOL: getTime | paudalho"
                }
              }
            ]
          }
        })
        .mockResolvedValueOnce({
          data: {
            choices: [
              {
                message: {
                  content: "O horário em Paudalho (Pernambuco) é o mesmo de Brasília: 22:30."
                }
              }
            ]
          }
        });

      const response = await request(app)
        .post("/chat")
        .send({ message: "e em paudalho?" });

      expect(response.status).toBe(200);
      expect(response.body.reply).toBe("O horário em Paudalho (Pernambuco) é o mesmo de Brasília: 22:30.");
    });
  });
});
