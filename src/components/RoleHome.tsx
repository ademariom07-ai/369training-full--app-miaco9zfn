import React from 'react'
import {Package,BookOpen,Bot,ChevronRight,Contact,Crown,Medal,Scale,FlaskConical,History,Ruler,Star,UserCog,Library,Sparkles,MessageCircle,Store,CircleHelp,Compass,Briefcase,Clapperboard,CalendarDays,ClipboardCheck,Dumbbell,Home,Inbox,Leaf,LogOut,Menu,RefreshCw,ShieldCheck,Trophy,UserRound,Users,Wallet,type LucideIcon} from 'lucide-react'
import type {OwnProfile} from '@/lib/supabase/profiles'
import InstallApp from '@/components/InstallApp'
import {IsisIntro} from '@/components/Brand369'

// Menus por perfil verificado. Só organiza a tela: a autorização continua no servidor.
export type RoleKind='aluno'|'parceiro'|'parceiro_pendente'|'admin'
export type RoleView={id:string,label:string,icon:LucideIcon,summary:string}

export function roleKind(profile:Pick<OwnProfile,'role'|'approved'>):RoleKind{
 if(profile.role==='admin')return 'admin'
 if(profile.role==='profissional')return profile.approved?'parceiro':'parceiro_pendente'
 return 'aluno'
}

const inicio:RoleView={id:'inicio',label:'Visão geral',icon:Home,summary:'Resumo do seu espaço.'}
const perfil:RoleView={id:'perfil',label:'Meu perfil',icon:UserRound,summary:'Nome exibido e dados da conta.'}
const perfilPro:RoleView={id:'perfil',label:'Meu perfil',icon:UserRound,summary:'Dados pessoais, cadastro profissional (verificação e aprovação) e meus vídeos.'}
const esg:RoleView={id:'esg',label:'Projetos sociais',icon:Leaf,summary:'Projetos sociais e ambientais da comunidade (ESG).'}
const ia:RoleView={id:'ia',label:'Treinos com IA',icon:Sparkles,summary:'A IA monta uma sugestão de treino (ou dieta, para nutricionistas) em segundos.'}
const mensagens:RoleView={id:'mensagens',label:'Mensagens',icon:MessageCircle,summary:'Converse com seu profissional, seus alunos ou a equipe 369.'}
const comoFunciona:RoleView={id:'como-funciona',label:'Como funciona',icon:Compass,summary:'Os 3 pilares e o passo a passo da 369.'}
const pontos:RoleView={id:'pontos',label:'Pontos e ranking',icon:Medal,summary:'Seus pontos do mês, sua posição no ranking, seu link de indicação e o histórico.'}
const plano:RoleView={id:'plano',label:'Meu plano',icon:Crown,summary:'Seu plano, usos de IA do mês, usos extras e troca de plano.'}
const carteira:RoleView={id:'carteira',label:'Carteira',icon:Wallet,summary:'Saldo, cashback do ranking, extrato e saque por Pix.'}

const menus:Record<RoleKind,RoleView[]>={
 // Ordem: do mais usado para o menos usado (rotina do dia primeiro; conta e ajuda no fim).
 aluno:[inicio,
  {id:'treino',label:'Meu treino / dieta',icon:Dumbbell,summary:'O treino de hoje no topo, de quem é cada plano, seu acompanhamento e a dieta.'},
  mensagens,
  {id:'agenda',label:'Agenda e planner',icon:CalendarDays,summary:'Calendário com atendimentos, treinos e seus compromissos, com lembrete.'},
  {id:'checkin',label:'Check-in e mensalidade',icon:ClipboardCheck,summary:'Responda o check-in do seu profissional e pague a mensalidade pelo app.'},
  {id:'isis-aluno',label:'Ísis — sua assistente',icon:Bot,summary:'Encontre o profissional que combina com você e, conforme o plano, peça seu treino por voz, a dieta e a rotina da semana com o Radar.'},
  {id:'medidas',label:'Medidas e fotos',icon:Ruler,summary:'Peso, medidas, gordura corporal e fotos de antes e depois, com gráficos.'},
  {id:'desafios',label:'Desafios e água',icon:Trophy,summary:'Aceite desafios, marque seus dias e acompanhe a água que você bebe, com lembretes.'},
  {id:'profissionais',label:'Encontrar profissionais',icon:Users,summary:'Busque por modalidade, perto de você ou online, e veja a vitrine de cada um.'},
  {id:'conteudos',label:'Conteúdos e e-books',icon:BookOpen,summary:'Aulas, vídeos, dicas, livros e materiais dos profissionais, grátis ou pagos.'},
  pontos,
  plano,
  carteira,
  esg,
  comoFunciona,
  {id:'parceiro',label:'Seja parceiro',icon:Briefcase,summary:'Cadastre-se como profissional da plataforma.'},
  perfil],
 parceiro:[inicio,
  {id:'alunos',label:'Meus alunos',icon:Users,summary:'Pedidos de vínculo e alunos ativos.'},
  {id:'treinos',label:'Treinos e dietas',icon:Dumbbell,summary:'Monte treinos por dia da semana ou dietas por refeição e acompanhe o que o aluno fez.'},
  mensagens,
  {id:'agenda',label:'Minha agenda',icon:CalendarDays,summary:'Horários disponíveis, regras e reservas.'},
  {id:'isis',label:'Ísis — assistente',icon:Bot,summary:'Peça em uma frase: a Ísis monta e ajusta os treinos dos seus alunos usando os registros deles, e envia quando você confirmar.'},
  {id:'pacotes',label:'Pacotes e acompanhamento',icon:Package,summary:'Seus pacotes (com preço, na vitrine) e o mês de cada aluno: aulas feitas, aulas para fechar, avaliações e mensalidade.'},
  {id:'rotina',label:'Check-ins e mensalidades',icon:ClipboardCheck,summary:'Check-ins que chegam sozinhos para os alunos, respostas com resumo da Ísis e mensalidade cobrada todo mês.'},
  ia,
  {id:'crm',label:'CRM — contatos',icon:Contact,summary:'Funil dos seus alunos e interessados, listas inteligentes (sumidos, retornos, aniversariantes, vencimentos), WhatsApp e lembretes.'},
  {id:'meus-exercicios',label:'Meus exercícios',icon:Library,summary:'Cadastre seus exercícios com explicação e vídeo para usar nos treinos.'},
  {id:'radar',label:'Radar 369',icon:FlaskConical,summary:'Estudos científicos recentes da sua área, resumidos em português toda semana, com dicas práticas e ideias de conteúdo.'},
  {id:'desafios-pro',label:'Desafios',icon:Trophy,summary:'Crie desafios para os seus alunos (dias marcados, treinos ou água) e veja quem está cumprindo.'},
  {id:'meus-conteudos',label:'Meus conteúdos',icon:BookOpen,summary:'Publique aulas, vídeos, dicas, e-books e materiais, grátis ou pagos, para todos, seus alunos ou um grupo.'},
  {id:'vitrine',label:'Minha vitrine',icon:Store,summary:'Apresentação, formação, modalidades e atendimento que os alunos veem.'},
  carteira,
  plano,
  pontos,
  esg,
  comoFunciona,
  perfilPro],
 parceiro_pendente:[inicio,
  {id:'agenda',label:'Minhas reservas',icon:CalendarDays,summary:'Reservas feitas com a sua conta.'},
  mensagens,esg,comoFunciona,perfilPro],
 admin:[inicio,
  {id:'verificacoes',label:'Verificações',icon:ShieldCheck,summary:'Fotos da etapa 2 dos parceiros e CPFs repetidos que pediram análise.'},
  {id:'usuarios',label:'Usuários',icon:UserCog,summary:'Busque contas, aprove ou recuse parceiros, suspenda, reative e exclua contas.'},
  {id:'aprovacoes',label:'Aprovações',icon:ShieldCheck,summary:'Cadastros profissionais aguardando análise.'},
  mensagens,
  {id:'feed',label:'Vídeos do feed',icon:Clapperboard,summary:'Aprove os vídeos dos profissionais antes de irem para o feed.'},
  {id:'avaliacoes',label:'Avaliações',icon:Star,summary:'Avaliações entre alunos e profissionais. Oculte as abusivas.'},
  {id:'desafios-admin',label:'Desafios',icon:Trophy,summary:'Desafios da equipe 369 para todos os alunos.'},
  {id:'conteudos-admin',label:'Conteúdos',icon:BookOpen,summary:'Aprove os conteúdos públicos dos profissionais e publique os da equipe 369.'},
  {id:'biblioteca',label:'Biblioteca de exercícios',icon:Library,summary:'Edite os textos dos exercícios oficiais e crie novos.'},
  {id:'participantes',label:'Participantes',icon:Users,summary:'Visão geral de alunos e profissionais.'},
  {id:'servicos',label:'Serviços recebidos',icon:Inbox,summary:'Eventos de serviços que chegaram à plataforma.'},
  {id:'esg',label:'Projetos ESG',icon:Leaf,summary:'Analise os projetos enviados.'},
  {id:'crm-admin',label:'CRM da plataforma',icon:Contact,summary:'Alunos e parceiros: planos, teste acabando, sumidos, sem plano, anotações e retornos.'},
  {id:'planos-admin',label:'Planos e cotas',icon:Crown,summary:'Valores dos planos, cotas de IA, período de teste, cortesias e pedidos.'},
  {id:'pontos-admin',label:'Pontos e ranking',icon:Medal,summary:'Ranking ao vivo e meses fechados de alunos e parceiros, com os componentes da fórmula.'},
  {id:'financeiro',label:'Financeiro',icon:Wallet,summary:'Saques das carteiras, comissão do sinal, reservas e rascunhos.'},
  {id:'termos-admin',label:'Termos e LGPD',icon:Scale,summary:'Termos de Uso, Política de Privacidade, aceite único e o agente jurídico que acompanha as leis.'},
  {id:'radar-admin',label:'Radar 369',icon:FlaskConical,summary:'Estudos da semana para os parceiros: atualizar agora, ocultar itens e publicar notas.'},
  {id:'prototipo',label:'Protótipo antigo',icon:History,summary:'Demonstração com dados fictícios usada antes do app real. Só referência.'},
  {id:'ranking',label:'Ranking — rascunhos',icon:Trophy,summary:'Regras de pontuação em preparação.'},
  comoFunciona,perfil],
}

// Menu do parceiro ajustado à área de atuação (psicologia não prescreve treino/dieta; nutrição trabalha com dietas…).
const proLabels:Record<string,{plans?:string,plansSummary?:string,ia?:string|null,isis:string,exercises:boolean}>={
 educacao_fisica:{isis:'Peça em uma frase: a Ísis monta e ajusta treinos usando os registros dos alunos e o Radar 369, e agenda seus atendimentos.',exercises:true},
 artes_marciais:{plans:'Treinos e sessões',plansSummary:'Monte sessões com técnica, rounds e força por dia da semana e acompanhe o que o aluno fez.',isis:'A Ísis monta sessões (técnica, condicionamento e força), usa o Radar 369 e agenda seus alunos.',exercises:true},
 fisioterapia:{plans:'Exercícios e programas',plansSummary:'Monte programas de exercícios terapêuticos por dia da semana e acompanhe dor e evolução.',isis:'A Ísis monta programas de exercícios a partir da dor e dos registros de cada paciente, usa o Radar 369 e agenda seus atendimentos.',exercises:true},
 nutricao:{plans:'Dietas',plansSummary:'Monte planos alimentares por refeição, com substituições, e acompanhe seus pacientes.',ia:'Dietas com IA',isis:'A Ísis monta e ajusta dietas por refeição, considera os treinos registrados, usa o Radar 369 e agenda suas consultas.',exercises:false},
 psicologia:{ia:null,isis:'A Ísis organiza sua agenda, prepara mensagens de acompanhamento e ideias de conteúdo, acompanha a adesão e traz o Radar 369. Sem diagnóstico.',exercises:false},
}
export function menuFor(kind:RoleKind,specialty?:string|null){
 const base=menus[kind],cfg=kind==='parceiro'&&specialty?proLabels[specialty]:undefined
 if(!cfg)return base
 return base.flatMap(item=>{
  if(item.id==='treinos')return specialty==='psicologia'?[]:[{...item,label:cfg.plans??item.label,summary:cfg.plansSummary??item.summary}]
  if(item.id==='ia')return cfg.ia===null?[]:[{...item,label:cfg.ia??item.label}]
  if(item.id==='meus-exercicios')return cfg.exercises?[item]:[]
  if(item.id==='isis')return [{...item,summary:cfg.isis}]
  return [item]
 })
}
export function roleMenu(profile:Pick<OwnProfile,'role'|'approved'>,specialty?:string|null){return menuFor(roleKind(profile),specialty)}
// Telas que agora ficam dentro de "Meu perfil" (endereços antigos continuam funcionando).
const profileAliases:Record<string,string>={cadastro:'perfil','meus-videos':'perfil'}
export function pickView(profile:Pick<OwnProfile,'role'|'approved'>,wanted:string,specialty?:string|null){
 const target=profileAliases[wanted]??wanted
 return roleMenu(profile,specialty).some(item=>item.id===target)?target:'inicio'
}

// Explicação curta de cada tela, em linguagem simples (botão "?" no topo).
const helps:Record<string,string>={
 pontos:'Pontos = coeficiente do plano × serviços do mês × indicações do mês (0 ou 1 indicação = ×1, 2 = ×2…) + nota (média das 100 últimas avaliações sem as 3 piores; sem avaliação, 5) + meses de casa. No plano grátis contam só a nota e os meses. Parceiro: aulas concluídas com avaliação do aluno (Pro Parceiro: 150 fixos). Aluno: aulas com o seu profissional ou, sem vínculo, cada R$ 1 gasto em planos e conteúdos. O mês fecha no dia 1 e a posição define o cashback.',
 'isis-aluno':'A busca por compatibilidade é grátis: responda cidade, área, objetivo, turno e formato e veja quem combina mais com você, com os motivos. Conversar com a Ísis usa 1 uso de IA do plano por mensagem: treino da semana (também por voz) a partir do Básico, depois do questionário de saúde; dieta a partir dos seus treinos e rotina da semana com o Radar 369 no Pro e no Premium. Se você tem profissional, ele revisa o treino e a dieta antes de valer.',
 inicio:'Aqui você vê o seu próximo passo, os vídeos dos profissionais e os atalhos para tudo.',
 'como-funciona':'Explica os 3 pilares da 369 — foco, disciplina e estratégia — e o caminho para começar.',
 profissionais:'Escolha a modalidade e veja quem atende perto de você ou online. Abra a vitrine, conheça o profissional e toque em "Quero ser acompanhado". Quando ele aceitar, ele monta seus treinos e você vê os horários dele.',
 mensagens:'Converse com o seu profissional ou com seus alunos, e com a equipe 369 quando precisar de ajuda. A equipe não lê as conversas entre aluno e profissional.',
 'admin:mensagens':'Conversas de suporte com alunos e profissionais. Use a busca para iniciar uma conversa. Conversas entre aluno e profissional são privadas e não aparecem aqui.',
 'meus-exercicios':'Seus exercícios aparecem para você e seus alunos e podem ser usados nos treinos. Use nomes claros e, se puder, um vídeo do YouTube mostrando a execução.',
 biblioteca:'Exercícios oficiais da 369. Nos 30 animados você edita nome, outros nomes, músculos e as dicas de cada fase (a animação continua a mesma). Também dá para criar exercícios novos com texto e vídeo; no campo do vídeo, toque em "Ísis, sugerir vídeo" para ela procurar no YouTube.',
 vitrine:'É o seu perfil público: aparece para os alunos na busca. Diga o que você faz, para quem, sua formação e se atende presencial ou online.',
 treino:'No topo, o treino de hoje com o botão "Começar treino". O selo verde mostra o plano do seu profissional; o roxo, o que você fez com a Ísis. Em "Meus planos" você vê os rascunhos e o que está com o profissional para revisão, e pede um treino novo à Ísis. "Meu acompanhamento" resume a próxima aula, o check-in e a mensalidade. Seu treino da semana (com vídeo de cada exercício) e sua dieta. Toque em "Começar treino guiado": um exercício por vez, com animação, sugestão de carga e cronômetro de descanso. Ou, depois de treinar, use "Concluí todos os exercícios". Na aba "Evolução" você vê seus gráficos.',
 isis:'Converse com a Ísis como com uma colega: "cria o treino da semana da Célia, ela sentiu a lombar", "tira o levantamento terra", "pode enviar". Ela usa o treino atual e a evolução dos últimos 60 dias de cada aluno (frequência, cargas, esforço, dor, recados). Pergunte também "quem está evoluindo e quem está parado?" ou peça o relatório da semana. Você pode falar pelo microfone.',
 desafios:'Toque em "Aceitar desafio" para participar. Nos desafios de treino e de água, o progresso conta sozinho; nos outros, marque cada dia cumprido. Na água, use +250 ml / +500 ml e ligue os lembretes em "Meta e lembretes".',
 pacotes:'Em "Acompanhamento do mês": as aulas que já passaram para marcar como concluída ou faltou (com o que o aluno disse na avaliação) e um cartão por aluno com pacote, aulas do mês, avaliações e mensalidade atrasada. Em "Meus pacotes": crie seus pacotes com nome, tipo de atendimento, preço por mês, aulas por mês e o que inclui. Os ativos aparecem na sua vitrine. Depois, em Meus alunos → ficha do aluno, escolha o pacote dele e, se quiser, ligue a mensalidade com o preço do pacote. O tipo define a avaliação: aula a aula (presencial) e também o mês (semipresencial, online e offline).',
 rotina:'Check-ins: escolha um modelo, ajuste as perguntas, a frequência e os alunos. No dia marcado o check-in aparece para o aluno com aviso no celular; as respostas chegam aqui (com a variação desde a última) e a Ísis resume quando você pedir. Mensalidades: defina valor e dia de cada aluno; a cobrança aparece sozinha 5 dias antes, o aluno paga pelo app (com o Mercado Pago conectado) ou você marca "Recebido".',
 checkin:'Quando o seu profissional pede um check-in, ele aparece aqui e na tela inicial: responda em 1 minuto. A mensalidade da consultoria também aparece aqui; pague pelo app (Pix ou cartão) ou combine com ele.',
 'desafios-pro':'Crie desafios para os seus alunos: marcar cada dia (ex.: alongamento), dias com treino registrado ou dias com a meta de água. Acompanhe o progresso de cada participante.',
 verificacoes:'Parceiros: confira as 3 fotos (documento, selfie com documento, selfie com a carteira do conselho) e o número no site do conselho; aprove ou recuse com motivo. Também aparecem as alterações de dados dos parceiros (nome, celular, CPF, região, vitrine), os pedidos de exclusão de conta, as trocas de fotos e os registros profissionais (CREF, CRP, CRN, CREFITO, artes marciais) novos ou alterados. Depois da decisão, só o parceiro vê as fotos. CPFs: quem informou um CPF que já está em outra conta e pediu análise.',
 radar:'Toda semana a 369 busca estudos novos no PubMed (base oficial de artigos científicos) sobre a sua área e resume em português: o que o estudo achou, o nível de evidência, o que muda na prática e uma ideia de post. Sempre com o link do estudo original. Na aba "Ranking de exercícios" você vê, para cada músculo, os exercícios com nota de 0 a 100, o ajuste que faz diferença, o erro a evitar e os links por trás da nota. A nota junta três fontes: pesquisas científicas, profissionais reconhecidos na web e o que os profissionais da 369 mais prescrevem — e se atualiza sozinha.',
 'termos-admin':'Edite e publique os documentos (cada publicação vira uma versão nova). Em "Aceite único" escolha quais documentos alunos e parceiros aceitam de uma vez só. O agente jurídico pesquisa toda segunda leis, normas da ANPD, decisões e resoluções dos conselhos e sugere ajustes — você revisa e decide.',
 'radar-admin':'Os estudos são buscados toda segunda às 2h (UTC) — domingo 23h em Brasília. "Atualizar agora" busca na hora. Oculte o que não fizer sentido e publique notas (ex.: resoluções dos conselhos) para uma área ou para todas.',
 prototipo:'Telas da demonstração antiga (antes do app real), com dados fictícios guardados só no navegador. Não mexe no banco. Fica aqui só como referência de ideias.',
 usuarios:'Busque por nome ou e-mail. Em "Pedidos de parceiro" você aprova ou recusa quem pediu para ser parceiro (com motivo). Também suspende ou reativa parceiros e exclui contas (pede o motivo e a confirmação com o e-mail). Se a conta tiver registros que precisam ficar guardados, ela é anonimizada e o login é bloqueado. Tudo fica no registro de ações.',
 avaliacoes:'As 100 avaliações mais recentes. Oculte comentários ofensivos ou falsos, sempre com motivo. A média de cada pessoa usa as 100 últimas avaliações sem as 3 piores.',
 'desafios-admin':'Desafios da equipe 369, visíveis para todos os alunos.',
 medidas:'Registre peso e medidas (ou peça ao seu profissional) e veja os gráficos. As fotos de frente, lado e costas ficam privadas; compartilhe com seu profissional se quiser. Use "Comparar" para ver antes e depois.',
 conteudos:'Aulas, vídeos, dicas, e-books e materiais. Em "Do meu profissional" ficam os que o seu profissional enviou; em "Para todos", os da comunidade. Os pagos mostram o preço: combine com o profissional e ele libera o acesso.',
 'meus-conteudos':'Publique conteúdos grátis ou pagos. Escolha para quem: todos os alunos da 369 (passa pela aprovação da equipe), todos os seus alunos ou alunos escolhidos (você pode salvar grupos, como "Turma da manhã"). Nos pagos, libere o acesso de quem pagou.',
 'conteudos-admin':'Conteúdos públicos enviados pelos profissionais esperando aprovação, e os conteúdos da equipe 369 (publicados direto para todos).',
 ia:'A IA monta uma sugestão a partir das suas respostas. Para o aluno, só treino e depois do questionário de saúde; se tiver profissional, ele revisa antes. O profissional pode gerar treino ou dieta (nutricionistas) e editar antes de publicar.',
 'aluno:agenda':'No planner você vê o mês inteiro: o número em cada dia mostra quantos compromissos faltam (atendimentos, treinos do seu plano e o que você anotar). Toque no dia para ver os horários, marque como feito e o número diminui. Crie compromissos com lembrete de 2 h, 1 h, 30 min ou 15 min antes, com som. Agende direto com o seu profissional mais abaixo e acompanhe os pagamentos.',
 carteira:'Seu saldo na 369: o cashback do ranking entra aqui quando o mês é confirmado. Parceiros: as tarifas das aulas concluídas saem daqui. Com saldo a partir do mínimo, peça o saque por Pix.',
 esg:'Projetos sociais e ambientais. Você pode sugerir um projeto e a equipe analisa.',
 parceiro:'Quer atender alunos pela 369? Informe sua área e seu registro profissional (por exemplo CREF ou CRN). A equipe analisa e libera as funções de parceiro.',
 perfil:'Parceiros: nas abas ficam também o Cadastro profissional (verificação e aprovação) e Meus vídeos. O sino mostra o que está pendente. Seu nome, seu celular e seu CPF (guardamos só os 2 últimos dígitos). Mantenha o celular certo para os profissionais conseguirem falar com você. Em Notificações, ative os avisos no celular (mensagens, treinos, água). No fim da página você pode excluir sua conta e seus dados (LGPD).',
 alunos:'Pedidos de alunos que querem ser acompanhados por você e seus alunos ativos. Toque em "Abrir ficha do aluno" para ver tudo dele num lugar só: treinos e dietas, o que fez e a evolução, medidas e fotos, mensagem e avaliação. Vínculos encerrados deixam de aparecer. Aceite pedidos para montar treinos e liberar sua agenda. Você vê a nota de cada aluno e pode avaliar quem você acompanha.',
 'parceiro:agenda':'Defina os dias e horários em que você atende e as regras de agendamento. Logo abaixo ficam as reservas feitas.',
 treinos:'Escolha o aluno e monte o treino por dia da semana (com séries, repetições e vídeo) ou a dieta por refeição. Você também vê os treinos que o aluno gerou com IA, para revisar. Mais abaixo: o que o aluno fez e a avaliação física (medidas e fotos, se ele compartilhar).',
 'meus-videos':'Publique vídeos do YouTube. A equipe aprova e eles aparecem primeiro para os alunos da sua região.',
 cadastro:'Seus dados profissionais e a situação da sua aprovação. Para aceitar alunos, conclua a Etapa 2: CPF confirmado e 3 fotos rápidas, analisadas pela equipe 369.',
 'parceiro_pendente:agenda':'Reservas feitas com a sua conta.',
 aprovacoes:'Cadastros de profissionais esperando análise. Aprove ou recuse com um motivo.',
 feed:'Vídeos enviados pelos profissionais. Só vão para o feed dos alunos depois que você aprova.',
 participantes:'Lista de alunos e profissionais da plataforma.',
 servicos:'Registros de serviços recebidos de outros sistemas.',
 financeiro:'Saques pedidos pelas carteiras (faça o Pix e marque como pago), comissão do sinal online e os rascunhos antigos de reserva e cashback.',
 ranking:'Rascunhos das regras de pontuação. Nada é aplicado aos usuários ainda.',
}
export function viewHelp(kind:RoleKind,view:string){return helps[kind+':'+view]||helps[view]||''}

// Benefícios da plataforma mostrados na Visão geral de cada perfil.
const benefits:Partial<Record<RoleKind,{icon:LucideIcon,title:string,text:string,view:string}[]>>={
 aluno:[
  {icon:Users,title:'Profissionais de verdade',text:'Personal, nutricionista, fisioterapeuta, psicólogo ou professor de luta, perto de você ou online.',view:'profissionais'},
  {icon:Dumbbell,title:'Treino e dieta no celular',text:'Seu plano da semana com os exercícios animados e as refeições do dia.',view:'treino'},
  {icon:Ruler,title:'Sua evolução à vista',text:'Registre o que fez, suas medidas e fotos, e acompanhe tudo em gráficos.',view:'medidas'},
  {icon:CalendarDays,title:'Agenda fácil',text:'Marque horários com seu profissional e pague o sinal pelo app.',view:'agenda'},
  {icon:Trophy,title:'Constância todo dia',text:'Desafios, lembretes de água e de treino para você não parar.',view:'desafios'},
  {icon:BookOpen,title:'Conteúdos e e-books',text:'Aulas, dicas e materiais dos profissionais, grátis ou pagos.',view:'conteudos'},
 ],
 parceiro:[
  {icon:Store,title:'Vitrine para novos alunos',text:'Apareça para quem está perto de você ou busca atendimento online.',view:'vitrine'},
  {icon:CalendarDays,title:'Agenda com sinal',text:'Seus serviços e valores, horários livres e sinal pago pelo app.',view:'agenda'},
  {icon:Users,title:'Ficha completa do aluno',text:'Treinos, o que ele fez, dor relatada, medidas, fotos e mensagens em um só lugar.',view:'alunos'},
  {icon:Bot,title:'Ísis, sua assistente',text:'Monta e ajusta treinos e dietas com base nos registros, e agenda por você.',view:'isis'},
  {icon:FlaskConical,title:'Radar 369',text:'Estudos científicos da sua área toda semana, resumidos em português.',view:'radar'},
  {icon:Clapperboard,title:'Conteúdo e alcance',text:'Vídeos no feed da sua região, e-books e desafios para seus alunos.',view:'meus-conteudos'},
 ],
}
const titles:Record<RoleKind,{badge:string,title:string,text:string}>={
 aluno:{badge:'Aluno',title:'Foco, disciplina e estratégia para a sua evolução',text:'Defina seu objetivo, encontre profissionais perto de você ou online e acompanhe sua rotina em um só lugar.'},
 parceiro:{badge:'Parceiro',title:'Sua vitrine e seu consultório digital',text:'Apareça para alunos da sua região, organize sua agenda e acompanhe seus alunos em um só lugar.'},
 parceiro_pendente:{badge:'Parceiro em análise',title:'Cadastro profissional em análise',text:'Assim que a equipe aprovar seu cadastro, agenda, alunos e treinos serão liberados aqui.'},
 admin:{badge:'Administração',title:'Painel administrativo',text:'Aprovações, participantes e configurações da plataforma. Rascunhos financeiros não ativam pagamentos.'},
}

function firstName(name:string){return name.trim().split(/\s+/)[0]||'você'}

// Rodapé do celular: os 4 mais usados de cada perfil + "Menu" (lista completa, vertical).
const bottomIds:Record<RoleKind,[string,string][]>={
 aluno:[['inicio','Início'],['treino','Treino'],['agenda','Agenda'],['mensagens','Mensagens']],
 parceiro:[['inicio','Início'],['alunos','Alunos'],['agenda','Agenda'],['mensagens','Mensagens']],
 parceiro_pendente:[['inicio','Início'],['perfil','Cadastro'],['mensagens','Mensagens'],['como-funciona','Ajuda']],
 admin:[['inicio','Início'],['usuarios','Usuários'],['verificacoes','Verificações'],['mensagens','Mensagens']],
}
const Count=({n,label}:{n:number,label:string})=>n>0?<span className="ml-auto min-w-5 rounded-full bg-[#33325a] px-1.5 text-center text-xs font-bold text-[#f7f6f2]" aria-label={n+' '+label}>{n>99?'99+':n}</span>:null

// Tamanho da letra (acessibilidade): aumenta o app inteiro, guardado neste aparelho.
const FONT_KEY='369:tamanho-letra',fontSteps=[100,115,130,145]
const readFont=()=>{try{const v=Number(localStorage.getItem(FONT_KEY));return fontSteps.includes(v)?v:100}catch{return 100}}
function applyFont(v:number){try{document.documentElement.style.fontSize=v===100?'':v+'%'}catch{/* sem documento */}}
export function FontSizeControl(){
 const [size,setSize]=React.useState(readFont)
 React.useEffect(()=>{applyFont(size);try{localStorage.setItem(FONT_KEY,String(size))}catch{/* sem armazenamento */}},[size])
 const i=fontSteps.indexOf(size),btn='flex h-11 min-w-11 items-center justify-center rounded-full bg-white/70 px-2 font-extrabold text-[#33325a] disabled:opacity-40'
 return <div className="flex items-center gap-1" role="group" aria-label="Tamanho da letra">
  <button type="button" className={btn+' text-sm'} disabled={i<=0} aria-label="Diminuir a letra" onClick={()=>setSize(fontSteps[Math.max(0,i-1)])}>A−</button>
  <button type="button" className={btn+' text-lg'} disabled={i>=fontSteps.length-1} aria-label="Aumentar a letra" onClick={()=>setSize(fontSteps[Math.min(fontSteps.length-1,i+1)])}>A+</button>
 </div>
}

export function RoleShell({profile,view,onView,busy,onRefresh,onLogout,children,badges={},specialty}:{specialty?:string|null,profile:Pick<OwnProfile,'role'|'approved'|'display_name'>,view:string,onView:(id:string)=>void,busy:boolean,onRefresh:()=>void,onLogout:()=>void,children:React.ReactNode,badges?:Record<string,number>}){
 const kind=roleKind(profile),menu=menuFor(kind,specialty),current=menu.find(item=>item.id===view)||inicio
 const [help,setHelp]=React.useState(false),[drawer,setDrawer]=React.useState(false)
 React.useEffect(()=>{setHelp(false);setDrawer(false)},[current.id])
 const bottom=bottomIds[kind].map(([id,short])=>({item:menu.find(m=>m.id===id),short})).filter((b):b is {item:RoleView,short:string}=>!!b.item)
 const restCount=menu.filter(m=>!bottom.some(b=>b.item.id===m.id)).reduce((t,m)=>t+(badges[m.id]||0),0)
 const go=(id:string)=>{setDrawer(false);onView(id)}
 const list=<nav aria-label="Menu do perfil" className="flex flex-col gap-1">
  {menu.map(item=>{const Icon=item.icon,active=item.id===current.id
   return <button key={item.id} type="button" aria-current={active?'page':undefined} onClick={()=>go(item.id)}
    className={'flex min-h-11 shrink-0 items-center gap-3 rounded-[10px_22px_10px_22px] px-3 py-2 text-left text-sm font-semibold '+(active?'bg-[#a5ce41] text-[#33325a]':'text-[#626274] hover:bg-[#eeedf4]')}>
    <Icon aria-hidden="true" className="h-4 w-4 shrink-0"/>{item.label}<Count n={badges[item.id]||0} label={item.id==='mensagens'?'não lidas':'novidades'}/></button>})}
 </nav>
 const account=<div className="mt-3 flex flex-col gap-2 border-t border-[#dddee4] pt-3">
  <button type="button" disabled={busy} onClick={onRefresh} className="flex min-h-11 items-center gap-3 px-3 text-sm text-[#626274]"><RefreshCw aria-hidden="true" className="h-4 w-4"/>Atualizar conta</button>
  <button type="button" disabled={busy} onClick={onLogout} className="flex min-h-11 items-center gap-3 px-3 text-sm text-[#626274]"><LogOut aria-hidden="true" className="h-4 w-4"/>Sair deste dispositivo</button>
 </div>
 return <div className="role-home mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-5 pb-24 md:grid-cols-[230px_minmax(0,1fr)] md:pb-0" data-role={kind}>
  <aside className="hidden min-w-0 rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-3 md:sticky md:top-4 md:block md:self-start">
   <img src="/assets/brand/logo-primary.png" alt="369 WELLNESS" className="mx-2 mb-3 h-12 w-auto"/>
   <p className="mx-2 mb-2 text-xs font-bold uppercase tracking-wider text-[#626274]">Seu espaço</p>
   {list}
   <div className="mt-3"><InstallApp compact/></div>
   {account}
  </aside>
  <div className="min-w-0 space-y-5">
   <header className="flex flex-wrap items-center justify-between gap-3 rounded-[12px_30px_12px_30px] bg-[#a5ce41] px-5 py-4 text-[#33325a]">
    <div><p className="text-sm font-semibold">{titles[kind].badge}</p><h1 className="text-2xl font-extrabold">Olá, {firstName(profile.display_name)}</h1></div>
    <div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold">{current.label}</p><FontSizeControl/>
     {viewHelp(kind,current.id)&&<button type="button" aria-expanded={help} aria-label={'Ajuda: '+current.label} onClick={()=>setHelp(v=>!v)} className="flex h-11 w-11 items-center justify-center rounded-full bg-white/70 text-[#33325a]"><CircleHelp aria-hidden="true" className="h-5 w-5"/></button>}</div>
   </header>
   {help&&viewHelp(kind,current.id)&&<p role="note" className="rounded-[12px_30px_12px_30px] border border-[#a5ce41] bg-[#f3f9e6] p-4">{viewHelp(kind,current.id)}</p>}
   {children}
  </div>
  {drawer&&<div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
   <button type="button" aria-label="Fechar menu" className="absolute inset-0 bg-[#33325a]/40" onClick={()=>setDrawer(false)}/>
   <div className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-[24px] bg-white p-4 pb-24 shadow-xl">
    <div className="mb-2 flex items-center justify-between"><p className="text-xs font-bold uppercase tracking-wider text-[#626274]">Seu espaço</p><button type="button" onClick={()=>setDrawer(false)} className="min-h-11 px-3 text-sm font-semibold text-[#626274]">Fechar</button></div>
    {list}<div className="mt-3"><InstallApp compact/></div>{account}
   </div>
  </div>}
  <nav aria-label="Atalhos" className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-5 border-t border-[#dddee4] bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
   {bottom.map(({item,short})=>{const Icon=item.icon,active=!drawer&&item.id===current.id,n=badges[item.id]||0
    return <button key={item.id} type="button" aria-current={active?'page':undefined} onClick={()=>go(item.id)} className={'relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold '+(active?'text-[#33325a]':'text-[#8a8a99]')}>
     <span className={'flex h-7 w-12 items-center justify-center rounded-full '+(active?'bg-[#a5ce41]':'')}><Icon aria-hidden="true" className="h-5 w-5"/></span>{short}
     {n>0&&<span className="absolute right-[18%] top-1 min-w-5 rounded-full bg-[#b42318] px-1 text-center text-[10px] font-bold text-white" aria-label={n+' novidades'}>{n>99?'99+':n}</span>}</button>})}
   <button type="button" aria-expanded={drawer} onClick={()=>setDrawer(v=>!v)} className={'relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold '+(drawer?'text-[#33325a]':'text-[#8a8a99]')}>
    <span className={'flex h-7 w-12 items-center justify-center rounded-full '+(drawer?'bg-[#a5ce41]':'')}><Menu aria-hidden="true" className="h-5 w-5"/></span>Menu
    {restCount>0&&<span className="absolute right-[18%] top-1 min-w-5 rounded-full bg-[#b42318] px-1 text-center text-[10px] font-bold text-white" aria-label={restCount+' novidades'}>{restCount>99?'99+':restCount}</span>}</button>
  </nav>
 </div>
}

export function RoleOverview({profile,onView,highlights,feed,journey,specialty}:{specialty?:string|null,profile:Pick<OwnProfile,'role'|'approved'>,onView:(id:string)=>void,highlights?:React.ReactNode,feed?:React.ReactNode,journey?:React.ReactNode}){
 const kind=roleKind(profile),info=titles[kind]
 return <div className="space-y-5">
  <section className="rounded-[12px_30px_12px_30px] bg-[#33325a] p-6 text-[#f7f6f2]">
   <p className="text-sm font-bold uppercase tracking-wider text-[#a5ce41]">{info.badge}</p>
   {benefits[kind]?<><h2 className="mt-2 text-2xl font-extrabold text-[#f7f6f2]">{kind==='parceiro'?'O que a 369 faz por você, profissional':'O que a 369 faz por você'}</h2>
    <ul className="mt-4 grid gap-3 sm:grid-cols-2">{benefits[kind]!.map(b=>{const Icon=b.icon,can=menuFor(kind,specialty).some(m=>m.id===b.view)
     const body=<><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#a5ce41] text-[#33325a]"><Icon aria-hidden="true" className="h-5 w-5"/></span>
      <span className="flex-1"><span className="block font-bold text-[#f7f6f2]">{b.title}</span><span className="block text-sm text-[#d5d4e1]">{b.text}</span></span>{can&&<ChevronRight aria-hidden="true" className="mt-2 h-5 w-5 shrink-0 text-[#a5ce41]"/>}</>
     return <li key={b.title}>{can?<button type="button" onClick={()=>onView(b.view)} className="flex h-full w-full items-start gap-3 rounded-[10px_22px_10px_22px] bg-white/10 p-3 text-left transition hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#a5ce41]">{body}</button>
      :<div className="flex h-full items-start gap-3 rounded-[10px_22px_10px_22px] bg-white/10 p-3">{body}</div>}</li>})}</ul>
    <p className="mt-3 text-xs text-[#d5d4e1]">Toque em um item para abrir.</p></>
   :<><h2 className="mt-2 text-2xl font-extrabold text-[#f7f6f2]">{info.title}</h2>
    <p className="mt-2 max-w-xl text-[#d5d4e1]">{info.text}</p></>}
  </section>
  {(kind==='aluno'||kind==='parceiro')&&<IsisIntro/>}
  {feed}
  {journey}
  {highlights}
  {(()=>{const cards=<div className="grid gap-3 sm:grid-cols-2">
   {menuFor(kind,specialty).filter(item=>item.id!=='inicio').map(item=>{const Icon=item.icon
    return <button key={item.id} type="button" onClick={()=>onView(item.id)} className="flex min-h-11 items-start gap-3 rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4 text-left hover:border-[#a5ce41]">
     <span className="rounded-full bg-[#eeedf4] p-2"><Icon aria-hidden="true" className="h-5 w-5"/></span>
     <span><span className="block font-bold">{item.label}</span><span className="block text-sm text-[#626274]">{item.summary}</span></span>
    </button>})}
  </div>
   // Admin usa os atalhos como painel; aluno e parceiro veem primeiro o caminho e o feed.
   return kind==='admin'?cards:<details className="rounded-[12px_30px_12px_30px] border border-[#dddee4] bg-white p-4"><summary className="min-h-11 cursor-pointer py-2 text-lg font-extrabold">Ver todas as funções</summary><div className="mt-3">{cards}</div></details>})()}
 </div>
}
