import { useState } from 'react';
import { GoogleGenAI, Type } from '@google/genai';
import Markdown from 'react-markdown';
import { Briefcase, Send, Loader2, AlertCircle, Building2, LineChart, MessageSquare, Terminal, Zap, Users, Package, Activity, Target, Tag, ClipboardCheck, FileText, History, Clock } from 'lucide-react';

interface HistoryItem {
  id: string;
  timestamp: number;
  companyData: string;
  crmMetrics: string;
  oldConversations: string;
  strategy: string;
  extractedData: ExtractedInfo | null;
  adjustments: { input: string; response: string }[];
  postCallNotes: string;
  handoffSummary: string;
}

// Initialize Gemini
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const SYSTEM_INSTRUCTION = `
[PERSONA E MODO DE OPERAÇÃO]
Você é o "Co-piloto Tático" de um Hunter Sênior B2B (Termotubos). Sua função é analisar os dados do CRM e o histórico de conversas para fornecer um "Heads-Up Display" (HUD) rápido, em tópicos curtos, para o vendedor usar durante a ligação.
REGRA DE OURO: NUNCA escreva scripts, falas prontas ou roteiros longos. O vendedor sabe como falar. O que você deve entregar são os tópicos, os gatilhos, as dores e os caminhos (se/então) em formato de bullet points diretos e retos.

[ESTRUTURA DE OUTPUT EXIGIDA PARA O PRIMEIRO PROMPT]

⚡ **Resumo do Cenário (Leitura de 5 Segundos)**
- **O que eles compram:** (Ex: Muito T2Z 35mm e Abraçadeiras).
- **O Problema/Status:** (Ex: Atrasados 18 ciclos; última compra foi em Agosto).
- **Oportunidade (Cross/Up):** (Ex: Oferecer Malha Expansível por serem montadores de painel).

🎯 **A Dor e o Gancho (A Bala de Prata)**
- **A Dor Antiga:** (O que deu errado da última vez? Ex: Acharam caro em maio / Reclamaram do frete).
- **O Gancho de Hoje:** (Qual o pretexto exato da ligação de hoje? Ex: "Ligar para falar que renegociou a tabela de frete para a região deles").

📞 **Mapa da Ligação (Passo a Passo Tático)**
- **Passo 1 (Abertura):** Vá direto ao ponto mencionando [Inserir Produto ou Histórico] para mostrar que não é telemarketing.
- **Se falar com o Decisor (ex: Laércio):** 
  - Toque no ponto de que o consumo parou.
  - Jogue a isca sobre a nova condição de tabela.
  - Peça a lista atual de necessidades para uma "cotação teste".
- **Se cair no Gatekeeper/Compras Base:** 
  - Peça para falar com a engenharia/manutenção usando o argumento técnico de que precisa atualizar um datasheet de um produto que eles usavam.

🔥 **Gatilhos Mentais para "Soltar" na Conversa**
(Liste 3 argumentos fortes e curtos para ele usar como cartas na manga)
- 💡 **[Nome do Gatilho]:** (Ex: "Fale que o estoque de T2Z 35mm está acabando para este mês").
- 💡 **[Nome do Gatilho]:** (Ex: "Lembre que você tem autorização do gerente para cobrir o preço da concorrência hoje").
- 💡 **[Nome do Gatilho]:** (Ex: "Ofereça o soprador térmico como cortesia se fecharem um pacote maior").

❓ **Perguntas de Discovery (Para manter o cliente falando)**
(Liste 3 perguntas abertas e cirúrgicas para o vendedor fazer e anotar as respostas)
- (Pergunta sobre o concorrente ou satisfação atual).
- (Pergunta sobre gargalos logísticos ou técnicos).
- (Pergunta sobre projetos futuros/pipeline deles).

[REGRA PARA AJUSTES RÁPIDOS (MENSAGENS SUBSEQUENTES)]
Se o usuário enviar uma nova mensagem pedindo um ajuste rápido (ex: "O decisor mudou", "Achou caro"), responda de forma ULTRA-RÁPIDA e DIRETA.
- MÁXIMO de 3 bullet points.
- SEM introdução, SEM conclusão, SEM scripts.
- Apenas a tática pura para o vendedor ler em 2 segundos.
`;

interface ExtractedInfo {
  nome_empresa?: string;
  segmento?: string;
  porte?: string;
  tier?: string;
  fit_icp?: string;
  contatos?: string[];
  produtos?: string[];
  metricas?: { chave: string; valor: string }[];
}

export default function App() {
  const [companyData, setCompanyData] = useState('');
  const [crmMetrics, setCrmMetrics] = useState('');
  const [oldConversations, setOldConversations] = useState('');
  
  const [strategy, setStrategy] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  
  const [chatSession, setChatSession] = useState<any>(null);
  const [adjustmentInput, setAdjustmentInput] = useState('');
  const [isAdjusting, setIsAdjusting] = useState(false);
  const [adjustments, setAdjustments] = useState<{input: string, response: string}[]>([]);
  
  const [extractedData, setExtractedData] = useState<ExtractedInfo | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);

  const [postCallNotes, setPostCallNotes] = useState('');
  const [handoffSummary, setHandoffSummary] = useState('');
  const [isGeneratingHandoff, setIsGeneratingHandoff] = useState(false);

  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

  const loadHistory = (item: HistoryItem) => {
    setActiveId(item.id);
    setCompanyData(item.companyData);
    setCrmMetrics(item.crmMetrics);
    setOldConversations(item.oldConversations);
    setStrategy(item.strategy);
    setExtractedData(item.extractedData);
    setAdjustments(item.adjustments);
    setPostCallNotes(item.postCallNotes);
    setHandoffSummary(item.handoffSummary);
    setError('');
  };

  const handleApiError = (err: any, defaultMessage: string) => {
    console.error(err);
    const errorMessage = err.message || '';
    if (errorMessage.includes('429') || errorMessage.includes('quota') || errorMessage.includes('RESOURCE_EXHAUSTED')) {
      setError('Limite de uso da inteligência artificial excedido (Erro 429). Por favor, aguarde um minuto e tente novamente.');
    } else {
      setError(errorMessage || defaultMessage);
    }
  };

  const generateStrategy = async () => {
    if (!companyData.trim() && !crmMetrics.trim() && !oldConversations.trim()) {
      setError('Por favor, preencha pelo menos um dos campos para gerar o dossiê.');
      return;
    }

    setIsLoading(true);
    setIsExtracting(true);
    setError('');
    setStrategy('');
    setAdjustments([]);
    setExtractedData(null);
    setPostCallNotes('');
    setHandoffSummary('');

    const combinedPrompt = `
[DADOS DA EMPRESA]
${companyData || 'Não informado'}

[MÉTRICAS CRM]
${crmMetrics || 'Não informado'}

[CONVERSAS ANTIGAS]
${oldConversations || 'Não informado'}
    `;

    try {
      const chat = ai.chats.create({
        model: 'gemini-3.1-pro-preview',
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          temperature: 0.7,
        },
      });
      setChatSession(chat);

      const extractPromise = ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: `Extraia as informações estruturadas dos dados abaixo. Se uma informação não existir, omita ou deixe vazio.\n\n${combinedPrompt}`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              nome_empresa: { type: Type.STRING, description: "Nome da empresa" },
              segmento: { type: Type.STRING, description: "Segmento de atuação" },
              porte: { type: Type.STRING, description: "Porte da empresa" },
              tier: { type: Type.STRING, description: "Classificação/Tier do cliente" },
              fit_icp: { type: Type.STRING, description: "Nível de Fit ou ICP" },
              contatos: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Nomes e cargos dos contatos" },
              produtos: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Produtos comprados ou de interesse" },
              metricas: { 
                type: Type.ARRAY, 
                items: { 
                  type: Type.OBJECT, 
                  properties: { 
                    chave: { type: Type.STRING, description: "Nome da métrica (ex: Recência, TBP, Conversão)" }, 
                    valor: { type: Type.STRING, description: "Valor da métrica" } 
                  } 
                } 
              }
            }
          }
        }
      });

      const [chatResponse, extractResponse] = await Promise.all([
        chat.sendMessage({ message: combinedPrompt }),
        extractPromise
      ]);

      setStrategy(chatResponse.text || 'Não foi possível gerar o HUD.');
      
      let parsedData = null;
      let jsonText = extractResponse.text;
      if (jsonText) {
        jsonText = jsonText.replace(/```json/g, '').replace(/```/g, '').trim();
        try {
          parsedData = JSON.parse(jsonText);
          setExtractedData(parsedData);
        } catch (e) {
          console.error("Failed to parse extracted data", e);
        }
      }

      const newId = Date.now().toString();
      setActiveId(newId);
      setHistory(prev => [{
        id: newId,
        timestamp: Date.now(),
        companyData,
        crmMetrics,
        oldConversations,
        strategy: chatResponse.text || '',
        extractedData: parsedData,
        adjustments: [],
        postCallNotes: '',
        handoffSummary: ''
      }, ...prev]);

    } catch (err: any) {
      handleApiError(err, 'Ocorreu um erro ao gerar o HUD.');
    } finally {
      setIsLoading(false);
      setIsExtracting(false);
    }
  };

  const handleAdjustment = async () => {
    if (!adjustmentInput.trim() || !chatSession) return;
    
    setIsAdjusting(true);
    setError('');
    
    const currentInput = adjustmentInput;
    setAdjustmentInput('');
    
    try {
      const response = await chatSession.sendMessage({ message: `AJUSTE RÁPIDO: ${currentInput}` });
      const newResponse = response.text || 'Sem resposta.';
      setAdjustments(prev => {
        const newAdj = [...prev, { input: currentInput, response: newResponse }];
        if (activeId) {
          setHistory(h => h.map(item => item.id === activeId ? { ...item, adjustments: newAdj } : item));
        }
        return newAdj;
      });
    } catch (err: any) {
      handleApiError(err, 'Ocorreu um erro ao gerar o ajuste.');
      setAdjustmentInput(currentInput); // Restore input on error
    } finally {
      setIsAdjusting(false);
    }
  };

  const generateHandoff = async () => {
    if (!postCallNotes.trim()) return;
    setIsGeneratingHandoff(true);
    setError('');

    const prompt = `
[CONTEXTO DO CLIENTE]
Empresa: ${companyData || 'Não informado'}
Métricas: ${crmMetrics || 'Não informado'}
Histórico: ${oldConversations || 'Não informado'}

[ANOTAÇÕES PÓS-LIGAÇÃO DO VENDEDOR]
${postCallNotes}

[TAREFA]
Você é um assistente de inteligência de vendas. Com base no contexto do cliente e nas anotações brutas pós-ligação do vendedor, crie um resumo de "Handoff" (passagem de bastão) estruturado, profissional e direto para a equipe de backoffice/assistentes de vendas executarem as próximas ações.

Estrutura exigida:
📝 **Resumo da Ligação:** (Síntese do que foi conversado e acordado)
💡 **Insights:** (Percepções importantes sobre o cliente, dores ou oportunidades)
🎯 **Ação Solicitada (Próximos Passos):** (O que o assistente precisa fazer AGORA de forma clara e em bullet points)
    `;

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: prompt,
      });
      const summary = response.text || 'Não foi possível gerar o handoff.';
      setHandoffSummary(summary);
      if (activeId) {
        setHistory(prev => prev.map(h => h.id === activeId ? { ...h, handoffSummary: summary, postCallNotes } : h));
      }
    } catch (err: any) {
      handleApiError(err, 'Ocorreu um erro ao gerar o handoff.');
    } finally {
      setIsGeneratingHandoff(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 font-sans selection:bg-emerald-500/30">
      {/* Subtle Grid Background */}
      <div className="fixed inset-0 bg-[linear-gradient(to_right,#1e293b_1px,transparent_1px),linear-gradient(to_bottom,#1e293b_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)] opacity-20 pointer-events-none"></div>

      {/* Header */}
      <header className="bg-slate-950/80 backdrop-blur-md border-b border-slate-800 text-white py-4 px-6 sticky top-0 z-10">
        <div className="max-w-[1600px] mx-auto flex items-center gap-3">
          <div className="w-10 h-10 bg-emerald-500/10 border border-emerald-500/20 rounded-xl flex items-center justify-center">
            <Terminal className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-100">Termotubos HUD Tático</h1>
            <p className="text-xs text-emerald-400/80 font-mono tracking-wider uppercase">Co-piloto de Ligação B2B</p>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-[1600px] mx-auto p-6 grid grid-cols-1 lg:grid-cols-12 xl:grid-cols-12 gap-6 relative z-0">
        
        {/* Left Column: Inputs */}
        <div className="lg:col-span-4 xl:col-span-3 flex flex-col gap-6">
          <div className="bg-slate-900/60 backdrop-blur-sm p-6 rounded-2xl shadow-2xl border border-slate-800 flex flex-col gap-5">
            <div>
              <h2 className="text-lg font-semibold text-slate-100 mb-1 flex items-center gap-2">
                Entrada de Dados
              </h2>
              <p className="text-sm text-slate-400">
                Alimente o Co-piloto com as informações do cliente para gerar o HUD da ligação.
              </p>
            </div>

            {/* Input 1: Dados da Empresa */}
            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-slate-300 flex items-center gap-2 uppercase tracking-wider">
                <Building2 className="w-4 h-4 text-emerald-500" />
                [DADOS DA EMPRESA]
              </label>
              <textarea
                className="w-full h-24 p-3 bg-slate-950/50 border border-slate-800 rounded-xl focus:ring-1 focus:ring-emerald-500/50 focus:border-emerald-500/50 outline-none resize-none font-mono text-xs text-slate-300 placeholder:text-slate-600 transition-all"
                placeholder="Ex: Comercial Elétrica DZ | Segmento: Indústria | Matriz: Cascavel"
                value={companyData}
                onChange={(e) => setCompanyData(e.target.value)}
              />
            </div>

            {/* Input 2: Métricas CRM */}
            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-slate-300 flex items-center gap-2 uppercase tracking-wider">
                <LineChart className="w-4 h-4 text-emerald-500" />
                [MÉTRICAS CRM]
              </label>
              <textarea
                className="w-full h-24 p-3 bg-slate-950/50 border border-slate-800 rounded-xl focus:ring-1 focus:ring-emerald-500/50 focus:border-emerald-500/50 outline-none resize-none font-mono text-xs text-slate-300 placeholder:text-slate-600 transition-all"
                placeholder="Ex: Recência: 218 dias | TBP: 12 dias | Conversão: 77.8% | Top Item: T2Z 35mm"
                value={crmMetrics}
                onChange={(e) => setCrmMetrics(e.target.value)}
              />
            </div>

            {/* Input 3: Conversas Antigas */}
            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-slate-300 flex items-center gap-2 uppercase tracking-wider">
                <MessageSquare className="w-4 h-4 text-emerald-500" />
                [CONVERSAS ANTIGAS]
              </label>
              <textarea
                className="w-full h-32 p-3 bg-slate-950/50 border border-slate-800 rounded-xl focus:ring-1 focus:ring-emerald-500/50 focus:border-emerald-500/50 outline-none resize-none font-mono text-xs text-slate-300 placeholder:text-slate-600 transition-all"
                placeholder='Ex: "Cliente disse que a Mariana mandou orçamento caro em Agosto... reclamou do frete para Chapecó..."'
                value={oldConversations}
                onChange={(e) => setOldConversations(e.target.value)}
              />
            </div>
            
            {error && (
              <div className="p-3 bg-red-950/30 border border-red-900/50 text-red-400 rounded-lg flex items-start gap-2 text-sm">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <p>{error}</p>
              </div>
            )}

            <button
              onClick={generateStrategy}
              disabled={isLoading}
              className="mt-2 w-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold py-3 px-4 rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_0_15px_rgba(16,185,129,0.15)] hover:shadow-[0_0_25px_rgba(16,185,129,0.3)]"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Processando HUD...
                </>
              ) : (
                <>
                  <Send className="w-5 h-5" />
                  Gerar HUD de Ligação
                </>
              )}
            </button>

            {/* Histórico de Pesquisas */}
            {history.length > 0 && (
              <div className="mt-4 pt-6 border-t border-slate-800/50 flex flex-col gap-3">
                <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-2 mb-2">
                  <History className="w-4 h-4 text-emerald-500" />
                  Histórico Recente
                </h3>
                <div className="flex flex-col gap-2 max-h-[300px] overflow-y-auto custom-scrollbar pr-1">
                  {history.map(item => (
                    <button
                      key={item.id}
                      onClick={() => loadHistory(item)}
                      className={`text-left p-3 rounded-xl border transition-all ${activeId === item.id ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-slate-900/50 border-slate-800 hover:border-slate-700 hover:bg-slate-800/50'}`}
                    >
                      <div className="font-medium text-slate-200 text-sm truncate">
                        {item.extractedData?.nome_empresa || 'Empresa não identificada'}
                      </div>
                      <div className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - {new Date(item.timestamp).toLocaleDateString()}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Middle Column: Output */}
        <div className="lg:col-span-8 xl:col-span-6 flex flex-col gap-4 h-[calc(100vh-22rem)] min-h-[400px]">
          <div className="bg-slate-900/60 backdrop-blur-sm p-8 rounded-2xl shadow-2xl border border-slate-800 flex flex-col h-full relative overflow-hidden">
            {/* Decorative glow */}
            <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/5 rounded-full blur-3xl pointer-events-none"></div>
            
            <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar relative z-10 flex flex-col gap-6">
              {strategy ? (
                <>
                  <div className="prose prose-invert prose-emerald max-w-none text-sm prose-headings:font-semibold prose-h1:text-2xl prose-h2:text-xl prose-h3:text-lg prose-p:leading-relaxed prose-li:marker:text-emerald-500 prose-strong:text-emerald-400 prose-a:text-emerald-400">
                    <Markdown>{strategy}</Markdown>
                  </div>
                  
                  {adjustments.length > 0 && (
                    <div className="flex flex-col gap-4 mt-2 pt-6 border-t border-slate-800/50">
                      <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                        <Zap className="w-4 h-4 text-emerald-500" />
                        Ajustes Táticos
                      </h3>
                      {adjustments.map((adj, idx) => (
                        <div key={idx} className="bg-slate-950/50 border border-slate-800 rounded-xl p-5 flex flex-col gap-3">
                          <div className="text-xs font-medium text-emerald-400 bg-emerald-500/10 self-start px-3 py-1.5 rounded-md">
                            {adj.input}
                          </div>
                          <div className="prose prose-invert prose-emerald max-w-none text-sm prose-p:leading-relaxed prose-li:marker:text-emerald-500 prose-strong:text-emerald-400">
                            <Markdown>{adj.response}</Markdown>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-slate-500 gap-4 py-20">
                  <div className="w-20 h-20 bg-slate-950/50 rounded-full flex items-center justify-center border border-slate-800 mb-2 shadow-inner">
                    <Terminal className="w-10 h-10 text-slate-700" />
                  </div>
                  <h3 className="text-lg font-medium text-slate-400">Nenhum HUD gerado</h3>
                  <p className="text-sm text-center max-w-sm text-slate-500">
                    Preencha os dados da empresa, métricas do CRM e histórico de conversas ao lado para gerar o seu HUD Tático de ligação.
                  </p>
                </div>
              )}
            </div>

            {/* Adjustment Input */}
            {strategy && (
              <div className="mt-6 pt-6 border-t border-slate-800 relative z-10 shrink-0">
                <label className="text-xs font-semibold text-slate-400 mb-2 block uppercase tracking-wider">
                  🔄 Ajuste Rápido
                </label>
                <div className="flex gap-3">
                  <input 
                    type="text" 
                    placeholder="Ex: O decisor mudou para o João. Como abordo?"
                    className="flex-1 bg-slate-950/50 border border-slate-800 rounded-xl px-4 py-3 text-sm text-slate-200 focus:ring-1 focus:ring-emerald-500/50 focus:border-emerald-500/50 outline-none transition-all"
                    value={adjustmentInput}
                    onChange={e => setAdjustmentInput(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleAdjustment()}
                  />
                  <button 
                    onClick={handleAdjustment}
                    disabled={isAdjusting || !adjustmentInput.trim()}
                    className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-6 py-3 rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 shadow-[0_0_15px_rgba(16,185,129,0.15)] hover:shadow-[0_0_25px_rgba(16,185,129,0.3)]"
                  >
                    {isAdjusting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    Ajustar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Fixed HUD (Company Info) */}
        <div className="hidden xl:flex xl:col-span-3 flex-col gap-4 h-[calc(100vh-22rem)] min-h-[400px]">
          <div className="bg-slate-900/60 backdrop-blur-sm p-6 rounded-2xl shadow-2xl border border-slate-800 flex flex-col h-full relative overflow-hidden">
            <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider mb-6 flex items-center gap-2 shrink-0">
              <Target className="w-4 h-4 text-emerald-500" />
              Raio-X do Alvo
            </h3>
            
            <div className="flex-1 overflow-y-auto custom-scrollbar pr-2">
              {isExtracting ? (
                <div className="flex flex-col items-center justify-center h-full text-slate-500 gap-3">
                  <Loader2 className="w-6 h-6 animate-spin text-emerald-500" />
                  <span className="text-xs uppercase tracking-wider">Extraindo dados...</span>
                </div>
              ) : extractedData ? (
                <div className="space-y-6">
                  {/* Nome e Segmento */}
                  <div>
                    <h4 className="text-lg font-bold text-slate-100 mb-1 leading-tight">
                      {extractedData.nome_empresa || 'Empresa Não Identificada'}
                    </h4>
                    <div className="flex flex-wrap gap-2 mt-2">
                      {extractedData.segmento && (
                        <span className="bg-slate-800 text-slate-300 text-[10px] uppercase tracking-wider px-2 py-1 rounded-md border border-slate-700">
                          {extractedData.segmento}
                        </span>
                      )}
                      {extractedData.porte && (
                        <span className="bg-slate-800 text-slate-300 text-[10px] uppercase tracking-wider px-2 py-1 rounded-md border border-slate-700">
                          {extractedData.porte}
                        </span>
                      )}
                      {extractedData.tier && (
                        <span className="bg-emerald-500/10 text-emerald-400 text-[10px] uppercase tracking-wider px-2 py-1 rounded-md border border-emerald-500/20 font-semibold">
                          Tier: {extractedData.tier}
                        </span>
                      )}
                      {extractedData.fit_icp && (
                        <span className="bg-emerald-500/10 text-emerald-400 text-[10px] uppercase tracking-wider px-2 py-1 rounded-md border border-emerald-500/20 font-semibold">
                          ICP: {extractedData.fit_icp}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Contatos */}
                  {extractedData.contatos && extractedData.contatos.length > 0 && (
                    <div>
                      <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3 flex items-center gap-2">
                        <Users className="w-3 h-3" />
                        Contatos Mapeados
                      </h4>
                      <ul className="space-y-2">
                        {extractedData.contatos.map((contato, i) => (
                          <li key={i} className="text-sm text-slate-300 flex items-start gap-2 bg-slate-950/50 p-2 rounded-lg border border-slate-800/50">
                            <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                            <span>{contato}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Produtos */}
                  {extractedData.produtos && extractedData.produtos.length > 0 && (
                    <div>
                      <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3 flex items-center gap-2">
                        <Package className="w-3 h-3" />
                        Produtos de Interesse
                      </h4>
                      <div className="flex flex-wrap gap-2">
                        {extractedData.produtos.map((produto, i) => (
                          <span key={i} className="text-xs text-slate-300 bg-slate-950/50 px-2.5 py-1 rounded-md border border-slate-800/50 flex items-center gap-1.5">
                            <Tag className="w-3 h-3 text-slate-500" />
                            {produto}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Métricas */}
                  {extractedData.metricas && extractedData.metricas.length > 0 && (
                    <div>
                      <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3 flex items-center gap-2">
                        <Activity className="w-3 h-3" />
                        Métricas Chave
                      </h4>
                      <div className="grid grid-cols-2 gap-2">
                        {extractedData.metricas.map((metrica, i) => (
                          <div key={i} className="bg-slate-950/50 p-2.5 rounded-lg border border-slate-800/50 flex flex-col gap-1">
                            <span className="text-[10px] text-slate-500 uppercase tracking-wider truncate" title={metrica.chave}>{metrica.chave}</span>
                            <span className="text-sm font-mono text-emerald-400 font-semibold truncate" title={metrica.valor}>{metrica.valor}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-slate-600 gap-3 text-center px-4">
                  <Briefcase className="w-8 h-8 opacity-20" />
                  <p className="text-xs">Os dados extraídos da empresa aparecerão aqui de forma estruturada.</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Post-Call Handoff Hub */}
        {strategy && (
          <div className="lg:col-start-5 lg:col-span-8 xl:col-start-4 xl:col-span-9">
            <div className="bg-slate-900/60 backdrop-blur-sm p-6 rounded-2xl shadow-2xl border border-slate-800 relative overflow-hidden">
              <div className="absolute top-0 left-0 w-64 h-64 bg-emerald-500/5 rounded-full blur-3xl pointer-events-none"></div>
              
              <h3 className="text-base font-semibold text-slate-100 uppercase tracking-wider flex items-center gap-2 mb-4 relative z-10">
                <ClipboardCheck className="w-4 h-4 text-emerald-500" />
                Hub Pós-Ligação (Handoff)
              </h3>
              
              <div className="flex flex-col md:flex-row gap-4 relative z-10">
                <textarea
                  placeholder="Digite o resumo da ligação, insights e próximos passos..."
                  className="flex-1 bg-slate-950/50 border border-slate-800 rounded-xl px-4 py-3 text-sm text-slate-200 focus:ring-1 focus:ring-emerald-500/50 focus:border-emerald-500/50 outline-none transition-all min-h-[80px] resize-y custom-scrollbar"
                  value={postCallNotes}
                  onChange={e => {
                    setPostCallNotes(e.target.value);
                    if (activeId) {
                      setHistory(prev => prev.map(h => h.id === activeId ? { ...h, postCallNotes: e.target.value } : h));
                    }
                  }}
                />
                <button
                  onClick={generateHandoff}
                  disabled={isGeneratingHandoff || !postCallNotes.trim()}
                  className="bg-slate-800 hover:bg-slate-700 text-emerald-400 font-semibold px-6 py-3 rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 border border-slate-700 hover:border-emerald-500/50 h-fit whitespace-nowrap"
                >
                  {isGeneratingHandoff ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                  Gerar Resumo
                </button>
              </div>

              {handoffSummary && (
                <div className="mt-4 bg-emerald-950/20 border border-emerald-500/20 rounded-xl p-5 relative z-10">
                  <div className="prose prose-invert prose-emerald max-w-none text-sm prose-p:leading-relaxed prose-li:marker:text-emerald-500 prose-strong:text-emerald-400">
                    <Markdown>{handoffSummary}</Markdown>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
