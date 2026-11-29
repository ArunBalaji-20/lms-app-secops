import 'dotenv/config';
import { PrismaClient, Role } from '@prisma/client';
import jwt from 'jsonwebtoken';

const prisma = new PrismaClient();
const SECRET = process.env.NEXTAUTH_SECRET ?? 'dev-secret-change-me';

const users: { azureOid: string; email: string; displayName: string; role: Role }[] = [
  { azureOid: 'dev-oid-admin',        email: 'admin@presidio.com',        displayName: 'Dev Admin',        role: 'admin' },
  { azureOid: 'dev-oid-manager',      email: 'manager@presidio.com',      displayName: 'Dev Manager',      role: 'manager' },
  { azureOid: 'dev-oid-orchestrator', email: 'orchestrator@presidio.com', displayName: 'Dev Orchestrator', role: 'orchestrator' },
  { azureOid: 'dev-oid-learner',      email: 'learner@presidio.com',      displayName: 'Dev Learner',      role: 'learner' },
];

type ResourceSeed = {
  resourceType: string;
  title: string;
  url: string;
  author?: string;
  sourceLabel?: string;
  durationMinutes?: number;
  sortOrder: number;
};

type ContentItemSeed = {
  title: string;
  contentType: string;
  url?: string;
  durationMinutes?: number;
  isRequired?: boolean;
  requiresSubmission?: boolean;
  allowedSubmissionTypes?: string[];
  submissionInstructions?: string;
  summary?: string;
  body?: string;
  keyIdeas?: unknown;
  topicAtAGlance?: unknown;
  resources?: ResourceSeed[];
};

type ModuleSeed = {
  title: string;
  description?: string;
  items: ContentItemSeed[];
};

type CourseSeed = {
  slug: string;
  title: string;
  description: string;
  difficulty: string;
  estimatedHours: number;
  isPublished: boolean;
  createdBy: string;
  tags: string[];
  modules: ModuleSeed[];
};

async function createModule(courseId: string, m: ModuleSeed, mIdx: number) {
  const mod = await prisma.module.create({
    data: { courseId, title: m.title, description: m.description ?? null, sortOrder: mIdx },
  });

  for (const [iIdx, it] of m.items.entries()) {
    await prisma.contentItem.create({
      data: {
        moduleId: mod.id,
        title: it.title,
        contentType: it.contentType,
        url: it.url ?? null,
        durationMinutes: it.durationMinutes ?? null,
        sortOrder: iIdx,
        isRequired: it.isRequired ?? true,
        requiresSubmission: it.requiresSubmission ?? false,
        allowedSubmissionTypes: it.allowedSubmissionTypes ?? [],
        submissionInstructions: it.submissionInstructions ?? null,
        summary: it.summary ?? null,
        body: it.body ?? null,
        keyIdeas: (it.keyIdeas as object) ?? undefined,
        topicAtAGlance: (it.topicAtAGlance as object) ?? undefined,
        resources: it.resources?.length
          ? { create: it.resources.map((r) => ({ ...r })) }
          : undefined,
      },
    });
  }
}

async function seedCourses() {
  const orchestrator = await prisma.user.findUniqueOrThrow({ where: { email: 'orchestrator@presidio.com' } });
  const admin = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@presidio.com' } });

  // ── Tracks ────────────────────────────────────────────────────────────────

  const aiTrack = await prisma.track.upsert({
    where: { slug: 'ai-enablement' },
    update: { title: 'AI Enablement', description: 'Practical AI literacy — from LLM fundamentals to building autonomous agents.', isPublished: true },
    create: { slug: 'ai-enablement', title: 'AI Enablement', description: 'Practical AI literacy — from LLM fundamentals to building autonomous agents.', isPublished: true, sortOrder: 1 },
  });

  const internalTrack = await prisma.track.upsert({
    where: { slug: 'internal-enablement' },
    update: { title: 'Internal Enablement', description: 'Core platform skills for Presidio engineers — Ansible, VKS, and OpenShift.', isPublished: true },
    create: { slug: 'internal-enablement', title: 'Internal Enablement', description: 'Core platform skills for Presidio engineers — Ansible, VKS, and OpenShift.', isPublished: true, sortOrder: 2 },
  });

  // ── Course catalog ─────────────────────────────────────────────────────────

  const catalog: (CourseSeed & { trackId: string })[] = [
    // ── AI Enablement ────────────────────────────────────────────────────────

    {
      trackId: aiTrack.id,
      slug: 'genai-foundations',
      title: 'GenAI Foundations',
      description: 'Understand how large language models work, master prompting, and ship your first AI-powered feature.',
      difficulty: 'beginner',
      estimatedHours: 6,
      isPublished: true,
      createdBy: orchestrator.id,
      tags: ['ai', 'llm', 'prompting', 'generative-ai'],
      modules: [
        {
          title: 'Understanding Large Language Models',
          description: 'How LLMs are trained and why they behave the way they do.',
          items: [
            {
              title: 'How LLMs Work — Under the Hood',
              contentType: 'youtube_embed',
              url: 'https://www.youtube.com/watch?v=zjkBMFhNj_g',
              durationMinutes: 60,
              isRequired: true,
              summary: 'Andrej Karpathy\'s accessible walkthrough of how large language models are trained, what next-token prediction really means, and why scale matters.',
              keyIdeas: [
                'LLMs are trained to predict the next token across trillions of examples',
                'The model compresses world knowledge into billions of floating-point weights',
                'Temperature and sampling control creativity vs. determinism at inference time',
                'Context window = the model\'s working memory — everything outside it is invisible',
                'RLHF fine-tunes a base model into the assistant you actually talk to',
              ],
              topicAtAGlance: {
                refresher: 'An LLM is a neural network trained on next-token prediction at massive scale. It compresses statistical patterns from text into weights, then samples from a probability distribution at inference time. Fine-tuning and RLHF steer the base model toward helpfulness.',
                analogy: 'Think of the base LLM as a world-class mimic who has read every book ever written. It can continue any sentence fluently — but it has no goals. RLHF is the coaching that turns the mimic into an assistant that actually tries to help you.',
              },
              resources: [
                { resourceType: 'video', title: 'But what is a GPT? Visual intro to transformers', url: 'https://www.youtube.com/watch?v=wjZofJX0v4M', author: '3Blue1Brown', sourceLabel: 'YouTube', durationMinutes: 27, sortOrder: 0 },
                { resourceType: 'article', title: 'A Visual Guide to LLM Sampling', url: 'https://towardsdatascience.com/how-to-sample-from-language-models-479f10078f04', sourceLabel: 'Towards Data Science', sortOrder: 1 },
                { resourceType: 'documentation', title: 'OpenAI Tokenizer', url: 'https://platform.openai.com/tokenizer', sourceLabel: 'OpenAI', sortOrder: 2 },
              ],
            },
            {
              title: 'Tokens, Context Windows & Embeddings',
              contentType: 'text',
              durationMinutes: 20,
              isRequired: true,
              summary: 'Everything flows through tokens. This topic unpacks how text becomes numbers, what context windows mean in practice, and why embeddings are the foundation of semantic search.',
              body: `## What Is a Token?

A token is the basic unit an LLM reads and writes. It is **not** a word — it's a chunk of characters determined by a vocabulary (commonly 50,000–100,000 tokens). As a rough rule of thumb:

- ~4 characters → 1 token
- 100 tokens ≈ 75 English words
- A typical page of text ≈ 500 tokens

\`\`\`
"Hello, world!" → ["Hello", ",", " world", "!"]  (4 tokens)
"Kubernetes"    → ["Kube", "rn", "etes"]          (3 tokens)
\`\`\`

Because tokenisation is sub-word, the model handles rare words and code identifiers gracefully — they just split into smaller pieces.

## Context Windows

The context window is the total number of tokens the model can "see" at once. It includes:

1. The **system prompt** you set
2. Every **prior message** in the conversation
3. The **current user message**
4. Space for the **model's reply**

| Model | Context window |
|---|---|
| GPT-4o | 128 k tokens |
| Claude Sonnet | 200 k tokens |
| Gemini 1.5 Pro | 1 M tokens |

**Practical impact**: If your conversation grows past the context window, the oldest messages are silently dropped. Design long-running agents to summarise and prune their history.

## Embeddings

An embedding is a vector — a list of numbers that represents the **meaning** of a piece of text. Texts that mean similar things sit close together in this high-dimensional space.

\`\`\`
"How do I restart a pod?"    → [0.23, -0.87, ..., 0.41]  (1536 numbers)
"Restarting Kubernetes pods" → [0.21, -0.85, ..., 0.43]  ← very close!
"I love pizza"               → [-0.91, 0.12, ..., -0.55] ← far away
\`\`\`

Embeddings power:
- **Semantic search** — find docs by meaning, not exact keywords
- **RAG** (Retrieval-Augmented Generation) — fetch relevant chunks before calling the LLM
- **Clustering** — group similar tickets, reviews, or support cases automatically`,
              keyIdeas: [
                '~4 characters = 1 token; pricing and context limits are measured in tokens',
                'Context window = model\'s working memory — older messages fall off silently',
                'Embeddings turn text into vectors so similarity can be measured mathematically',
                'RAG uses embeddings to fetch relevant context before calling the LLM',
              ],
              topicAtAGlance: {
                refresher: 'Tokens are sub-word units (~4 chars each). The context window is the total token budget for a single call — system prompt + history + current message + response. Embeddings are fixed-length vectors where semantic similarity maps to geometric closeness.',
                analogy: 'The context window is like a whiteboard. You can write anything on it, but it has fixed space. When it fills up, you have to erase the oldest notes to make room — the model never saw what you erased.',
              },
            },
          ],
        },
        {
          title: 'Prompting Techniques',
          description: 'Move from trial-and-error to structured, repeatable prompt engineering.',
          items: [
            {
              title: 'Prompt Engineering Fundamentals',
              contentType: 'youtube_embed',
              url: 'https://www.youtube.com/watch?v=_ZvnD73m40o',
              durationMinutes: 15,
              isRequired: true,
              summary: 'A structured introduction to zero-shot, few-shot, chain-of-thought, and system prompts — the four patterns that cover 90 % of real prompt engineering work.',
              keyIdeas: [
                'Zero-shot: just ask — works well for simple tasks on capable models',
                'Few-shot: provide 2–5 examples to lock in the output format',
                'Chain-of-thought (CoT): ask the model to "think step by step" before answering',
                'System prompts set the model\'s persona, constraints, and output format',
                'Temperature 0 = deterministic; Temperature 1 = creative — match to your use case',
              ],
              topicAtAGlance: {
                refresher: 'Zero-shot asks without examples; few-shot includes examples; CoT asks the model to reason before answering. System prompts define behaviour for the whole session. Temperature controls randomness at sampling time.',
                analogy: 'Prompting a model is like briefing a very smart contractor. Zero-shot = verbal brief. Few-shot = "here are three examples of what I want." Chain-of-thought = "walk me through your reasoning before you give me the answer." System prompt = the contract itself.',
              },
              resources: [
                { resourceType: 'documentation', title: 'Prompt Engineering Guide', url: 'https://www.promptingguide.ai/', sourceLabel: 'PromptingGuide.ai', sortOrder: 0 },
                { resourceType: 'article', title: 'OpenAI Best Practices for Prompt Engineering', url: 'https://platform.openai.com/docs/guides/prompt-engineering', sourceLabel: 'OpenAI Docs', sortOrder: 1 },
                { resourceType: 'article', title: 'Anthropic\'s Claude Prompting Guide', url: 'https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/overview', sourceLabel: 'Anthropic Docs', sortOrder: 2 },
              ],
            },
            {
              title: 'Advanced Prompting Patterns',
              contentType: 'text',
              durationMinutes: 25,
              isRequired: true,
              summary: 'ReAct, self-consistency, and structured output patterns that production AI systems actually use.',
              body: `## ReAct: Reason + Act

ReAct is the pattern behind most agent frameworks. The model interleaves **Thought → Action → Observation** steps until it reaches an answer.

\`\`\`
Thought: I need to check the current Kubernetes version.
Action: bash("kubectl version --short")
Observation: Client Version: v1.29.0 / Server Version: v1.28.5
Thought: The server is one minor version behind the client.
Answer: Your cluster is running 1.28.5; consider upgrading.
\`\`\`

This pattern makes reasoning transparent and debuggable — you can see exactly where the model went wrong.

## Self-Consistency

Instead of sampling once, generate **multiple reasoning paths** and take a majority vote. Useful for maths, logic, and high-stakes decisions where you want more than one shot.

\`\`\`python
answers = [llm(prompt) for _ in range(5)]
final = Counter(answers).most_common(1)[0][0]
\`\`\`

Cost: 5× tokens. Benefit: significantly higher accuracy on reasoning tasks.

## Structured Output

Force the model to respond in JSON or a specific schema using:

- **OpenAI function calling / JSON mode**
- **Anthropic's tool use**
- **Pydantic validators** (parse and retry on failure)

\`\`\`python
from pydantic import BaseModel

class Ticket(BaseModel):
    title: str
    severity: Literal["low", "medium", "high", "critical"]
    component: str

response = client.chat.completions.create(
    model="gpt-4o",
    response_format={"type": "json_object"},
    messages=[{"role": "user", "content": f"Classify this bug: {report}"}],
)
ticket = Ticket.model_validate_json(response.choices[0].message.content)
\`\`\`

## Meta-Prompting

Ask the model to **write or improve its own prompt**. Useful for bootstrapping prompts when you are not sure where to start:

> *"You are a prompt engineer. I want to build a system that classifies support tickets by urgency. Write me a system prompt for that classifier."*`,
              keyIdeas: [
                'ReAct interleaves Thought/Action/Observation loops — the basis of most agent frameworks',
                'Self-consistency samples multiple paths and takes a majority vote for higher accuracy',
                'Structured output (JSON mode / tool use) is essential for reliable downstream parsing',
                'Meta-prompting uses the model to write or improve its own prompts',
              ],
            },
          ],
        },
        {
          title: 'GenAI Lab',
          items: [
            {
              title: 'Build a Retrieval-Augmented Q&A Bot',
              contentType: 'assignment',
              durationMinutes: 90,
              isRequired: true,
              requiresSubmission: true,
              allowedSubmissionTypes: ['gitlab_url', 'text'],
              submissionInstructions: `Build a simple RAG (Retrieval-Augmented Generation) question-answering bot and submit a link to your GitLab repository.

**Minimum requirements:**

1. Ingest at least one document (PDF, markdown, or plain text) and chunk it into segments
2. Embed the chunks using any embedding model (OpenAI, Cohere, HuggingFace, etc.)
3. Store the embeddings in a vector store (FAISS, Chroma, Pinecone free tier, or pgvector)
4. At query time: embed the question, retrieve top-k chunks, and pass them to an LLM to generate an answer
5. Include a README that explains your architecture, the model(s) you used, and how to run it locally

**Bonus points:**
- Add a simple Streamlit or Gradio UI
- Show a comparison of answers with and without RAG
- Handle the case where the answer is not in the document

Submit your public GitLab repo URL, or paste your code directly if the repo is private.`,
              summary: 'Apply everything from this course by building a working RAG system end-to-end.',
            },
          ],
        },
      ],
    },

    {
      trackId: aiTrack.id,
      slug: 'ai-agents-fundamentals',
      title: 'AI Agents Fundamentals',
      description: 'Go beyond chatbots — learn how autonomous agents perceive, plan, and act using tools, memory, and multi-step reasoning.',
      difficulty: 'intermediate',
      estimatedHours: 8,
      isPublished: true,
      createdBy: orchestrator.id,
      tags: ['ai', 'agents', 'tool-use', 'langgraph', 'autonomy'],
      modules: [
        {
          title: 'What Are AI Agents?',
          description: 'The concepts that distinguish a chatbot from an autonomous agent.',
          items: [
            {
              title: 'Agents vs Chatbots — The Key Differences',
              contentType: 'youtube_embed',
              url: 'https://www.youtube.com/watch?v=F8NKVhkZZWI',
              durationMinutes: 18,
              isRequired: true,
              summary: 'A clear breakdown of what makes a system an "agent" — perception, memory, planning, and action — versus a stateless request-response chatbot.',
              keyIdeas: [
                'An agent has a goal, not just a prompt — it persists across multiple steps to achieve it',
                'Agents have four components: perception (input), memory, planning, and action (tools)',
                'Agentic loops run until a termination condition is met — they are not single-turn',
                'Tool use is what separates agents from pure language models',
                'Multi-agent systems assign specialised roles to multiple agents that collaborate',
              ],
              topicAtAGlance: {
                refresher: 'A chatbot takes input and returns output in one step. An agent receives a goal, plans a sequence of actions, calls tools (search, code execution, APIs), observes the results, updates its plan, and repeats until the goal is met or it gives up.',
                analogy: 'A chatbot is a very smart calculator — you press buttons, it gives an answer. An agent is an intern you give a task to. The intern figures out the steps, opens the right tabs, sends emails, checks back with you if stuck, and delivers a finished result.',
              },
              resources: [
                { resourceType: 'article', title: 'LLM Powered Autonomous Agents — Lilian Weng', url: 'https://lilianweng.github.io/posts/2023-06-23-agent/', author: 'Lilian Weng', sourceLabel: 'lilianweng.github.io', sortOrder: 0 },
                { resourceType: 'documentation', title: 'LangGraph Documentation', url: 'https://langchain-ai.github.io/langgraph/', sourceLabel: 'LangChain', sortOrder: 1 },
              ],
            },
            {
              title: 'Reasoning Loops, Memory & Tool Calling',
              contentType: 'text',
              durationMinutes: 30,
              isRequired: true,
              summary: 'A deep dive into how agents maintain state, call external tools, and avoid getting stuck in reasoning loops.',
              body: `## The Agentic Loop

Most agent frameworks implement a variation of this loop:

\`\`\`
while not done:
    thought   = llm.think(goal, history, observations)
    action    = llm.plan_next_action(thought, available_tools)
    if action == FINISH:
        return action.output
    observation = execute_tool(action)
    history.append((thought, action, observation))
\`\`\`

The loop terminates when the model decides to call a special \`FINISH\` action, or when a maximum step count is reached.

## Types of Memory

| Type | What it stores | Scope |
|---|---|---|
| **In-context** | Current conversation + observations | Single run |
| **External (vector)** | Chunked docs, past runs | Persistent |
| **Entity memory** | Extracted facts about people/things | Persistent |
| **Episodic** | Summaries of past task runs | Persistent |

In-context memory is free but finite. Anything you want the agent to recall across sessions needs to go into an external store.

## Tool Calling

Tools are functions the model can invoke. They are declared with a name, description, and JSON schema for their parameters:

\`\`\`json
{
  "name": "search_docs",
  "description": "Search internal documentation for an answer",
  "parameters": {
    "type": "object",
    "properties": {
      "query": { "type": "string", "description": "The search query" }
    },
    "required": ["query"]
  }
}
\`\`\`

The model decides **when** to call a tool based on the description. Write descriptions as if you are briefing a new colleague — be specific about what the tool does and when to use it.

## Guardrails

Unconstrained agents can:
- Loop forever (high cost, no result)
- Take irreversible actions (send emails, delete data)
- Hallucinate tool parameters

Mitigate with:
1. **Max steps** — hard limit on the loop count
2. **Confirmation gates** — pause and ask the user before destructive actions
3. **Output validation** — parse and validate tool call arguments before executing
4. **Sandboxing** — run code execution tools in isolated environments`,
              keyIdeas: [
                'The agentic loop: Think → Act → Observe → repeat until FINISH or max steps',
                'Four memory types: in-context (ephemeral), vector (semantic), entity, episodic',
                'Tool descriptions are the primary interface between the LLM and your system — write them precisely',
                'Guardrails (max steps, confirmation gates, validation) prevent runaway or destructive agents',
              ],
              topicAtAGlance: {
                refresher: 'Agents run a Thought→Action→Observation loop. Memory comes in four flavours: in-context (disappears after the run), vector (semantic retrieval), entity (facts about things), and episodic (summaries of past runs). Tool calling is how the model reaches outside the context window.',
                analogy: 'Memory types are like a developer\'s workspace: in-context = the terminal session (gone when you close it); vector memory = your search-indexed wiki; entity memory = your contact list; episodic memory = your project diary.',
              },
            },
          ],
        },
        {
          title: 'Building Your First Agent',
          items: [
            {
              title: 'Agent Frameworks Overview — LangGraph, CrewAI & AutoGen',
              contentType: 'youtube_embed',
              url: 'https://www.youtube.com/watch?v=qU2B5AQTvS8',
              durationMinutes: 22,
              isRequired: true,
              summary: 'A side-by-side comparison of the three most popular open-source agent frameworks: LangGraph (stateful graphs), CrewAI (role-based crews), and AutoGen (conversation-driven multi-agent).',
              keyIdeas: [
                'LangGraph models agents as directed graphs — great for complex branching workflows',
                'CrewAI assigns role/goal/backstory to each agent — natural for multi-agent collaboration',
                'AutoGen uses conversation as the coordination primitive — easy to prototype with',
                'All three frameworks sit on top of LLM providers — you can swap models without rewriting logic',
              ],
              resources: [
                { resourceType: 'documentation', title: 'LangGraph Quickstart', url: 'https://langchain-ai.github.io/langgraph/tutorials/introduction/', sourceLabel: 'LangChain', sortOrder: 0 },
                { resourceType: 'documentation', title: 'CrewAI Documentation', url: 'https://docs.crewai.com/', sourceLabel: 'CrewAI', sortOrder: 1 },
                { resourceType: 'article', title: 'AutoGen on GitHub', url: 'https://github.com/microsoft/autogen', author: 'Microsoft', sourceLabel: 'GitHub', sortOrder: 2 },
              ],
            },
            {
              title: 'Build a Multi-Tool Research Agent',
              contentType: 'assignment',
              durationMinutes: 120,
              isRequired: true,
              requiresSubmission: true,
              allowedSubmissionTypes: ['gitlab_url', 'text'],
              submissionInstructions: `Build an agent that can research a topic by searching the web and summarising findings.

**Requirements:**

1. Use any agent framework (LangGraph, CrewAI, AutoGen, or a raw OpenAI function-calling loop)
2. Give the agent at least **two tools**: a web search tool and a "save note" tool
3. The agent must accept a research question as input and produce a structured summary as output
4. Include at least three reasoning steps visible in the logs/trace

**What to submit:**
- GitLab repo URL (or paste code if private)
- A screenshot or text log showing the agent's reasoning trace for a sample query

**Bonus:**
- Add a memory store so the agent recalls past research topics
- Support multi-agent: one agent searches, another synthesises`,
            },
          ],
        },
      ],
    },

    // ── Internal Enablement ───────────────────────────────────────────────────

    {
      trackId: internalTrack.id,
      slug: 'ansible-automation',
      title: 'Ansible Automation',
      description: 'Go from zero to production-grade automation with Ansible — playbooks, roles, vault secrets, and real-world labs.',
      difficulty: 'intermediate',
      estimatedHours: 10,
      isPublished: true,
      createdBy: admin.id,
      tags: ['ansible', 'automation', 'infrastructure', 'devops'],
      modules: [
        {
          title: 'Ansible Core Concepts',
          description: 'Inventory, playbooks, and the push-based execution model.',
          items: [
            {
              title: 'Ansible Architecture & Inventory',
              contentType: 'youtube_embed',
              url: 'https://www.youtube.com/watch?v=1id6ERvfozo',
              durationMinutes: 20,
              isRequired: true,
              summary: 'A thorough introduction to Ansible\'s agentless architecture, the control node / managed node model, and how inventory files define your infrastructure.',
              keyIdeas: [
                'Ansible is agentless — it connects over SSH (or WinRM) without installing anything on managed nodes',
                'The control node runs Ansible; managed nodes are the targets',
                'Inventory files (INI or YAML) describe your hosts and group them logically',
                'Modules are idempotent units of work — running them twice produces the same result',
                'Playbooks are ordered lists of tasks written in human-readable YAML',
              ],
              topicAtAGlance: {
                refresher: 'Ansible\'s control node SSHes into managed nodes, runs Python modules, then disconnects. Inventory groups hosts (webservers, dbservers). Playbooks map host groups to ordered task lists. Modules are idempotent — they check current state before making changes.',
                analogy: 'Ansible is like a remote IT technician with a detailed checklist. They SSH in, check what\'s already done, do only what\'s missing, log off, and move to the next machine — no agent left behind, no manual steps forgotten.',
              },
              resources: [
                { resourceType: 'documentation', title: 'Ansible Getting Started', url: 'https://docs.ansible.com/ansible/latest/getting_started/index.html', sourceLabel: 'Ansible Docs', sortOrder: 0 },
                { resourceType: 'documentation', title: 'Ansible Inventory Guide', url: 'https://docs.ansible.com/ansible/latest/inventory_guide/intro_inventory.html', sourceLabel: 'Ansible Docs', sortOrder: 1 },
                { resourceType: 'article', title: 'Ansible vs Terraform vs Chef — When to Use What', url: 'https://www.redhat.com/en/topics/automation/ansible-vs-terraform', sourceLabel: 'Red Hat', sortOrder: 2 },
              ],
            },
            {
              title: 'Writing Your First Playbook',
              contentType: 'text',
              durationMinutes: 25,
              isRequired: true,
              summary: 'Structure a real Ansible playbook, understand how tasks map to modules, and use variables and loops to keep code DRY.',
              body: `## Playbook Structure

A playbook is a YAML file with one or more **plays**. A play targets a host group and runs an ordered list of tasks:

\`\`\`yaml
---
- name: Configure web servers
  hosts: webservers
  become: true          # run tasks with sudo

  vars:
    http_port: 80
    app_user: deployer

  tasks:
    - name: Ensure Nginx is installed
      ansible.builtin.package:
        name: nginx
        state: present

    - name: Start and enable Nginx
      ansible.builtin.service:
        name: nginx
        state: started
        enabled: true

    - name: Deploy site config
      ansible.builtin.template:
        src: nginx.conf.j2
        dest: /etc/nginx/nginx.conf
      notify: Restart Nginx

  handlers:
    - name: Restart Nginx
      ansible.builtin.service:
        name: nginx
        state: restarted
\`\`\`

## Key Concepts

**Idempotency** — Every module checks the current state before acting. Running the playbook ten times is safe; it only changes what is out of place.

**Handlers** — Tasks that run only when notified. The \`notify\` directive triggers a handler by name; handlers run once at the end of the play, even if notified multiple times.

**Variables** — Defined in \`vars\`, \`group_vars/\`, \`host_vars/\`, or passed via \`-e\` at runtime. Referenced with Jinja2 syntax: \`{{ http_port }}\`.

## Loops

\`\`\`yaml
- name: Create application users
  ansible.builtin.user:
    name: "{{ item }}"
    state: present
  loop:
    - alice
    - bob
    - carol
\`\`\`

## Running a Playbook

\`\`\`bash
# Dry run (check mode — no changes made)
ansible-playbook -i inventory.ini site.yml --check

# Actual run
ansible-playbook -i inventory.ini site.yml

# Limit to one host
ansible-playbook -i inventory.ini site.yml --limit webserver-01

# Extra vars at runtime
ansible-playbook -i inventory.ini site.yml -e "http_port=8080"
\`\`\``,
              keyIdeas: [
                'A play targets a host group; tasks run in order within a play',
                'Handlers run once at play end when notified — ideal for service restarts',
                '`become: true` escalates to sudo on the managed node',
                'Jinja2 `{{ variable }}` syntax is used everywhere — in tasks, templates, and conditionals',
                '`--check` mode does a dry run without making any changes',
              ],
              topicAtAGlance: {
                refresher: 'Playbooks have plays; plays have tasks. Tasks call modules (idempotent). Handlers are special tasks triggered by `notify` — they run once per play at the end, not every time they\'re notified. Variables use `{{ Jinja2 }}` syntax.',
                analogy: 'A playbook is like a recipe card. Each step (task) is idempotent — "if the onion is already chopped, skip this step." Handlers are like "serve immediately after plating" — they run at the end, once, no matter how many steps triggered them.',
              },
            },
          ],
        },
        {
          title: 'Day 1 Lab',
          items: [
            {
              title: 'Automate a Linux Server Setup',
              contentType: 'assignment',
              durationMinutes: 90,
              isRequired: true,
              requiresSubmission: true,
              allowedSubmissionTypes: ['gitlab_url', 'text'],
              submissionInstructions: `Write an Ansible playbook that fully configures a fresh Ubuntu 22.04 server.

**Your playbook must:**

1. Update apt cache and upgrade installed packages
2. Install: \`nginx\`, \`git\`, \`curl\`, \`ufw\`
3. Configure UFW to allow ports 22 and 80, deny everything else, and enable the firewall
4. Deploy a custom \`/var/www/html/index.html\` using an Ansible template (include the hostname with \`{{ ansible_hostname }}\`)
5. Ensure Nginx is started and enabled

**Submission:**
Push your playbook and inventory to a GitLab repo and submit the URL. Include a brief \`README.md\` describing how to run it.

**Hint:** Use \`ansible.builtin.ufw\`, \`ansible.builtin.template\`, and handlers for the Nginx restart.`,
              summary: 'Put Day 1 skills to work — automate a complete server setup from scratch.',
            },
          ],
        },
        {
          title: 'Roles, Collections & Vault',
          description: 'Scale beyond single playbooks with reusable roles and encrypted secrets.',
          items: [
            {
              title: 'Roles and Collections',
              contentType: 'youtube_embed',
              url: 'https://www.youtube.com/watch?v=jnd2Bm4HZeI',
              durationMinutes: 18,
              isRequired: true,
              summary: 'Roles bring structure to large Ansible projects; collections are the modern packaging and distribution mechanism for roles and modules.',
              body: `## Ansible Roles

A role is a standardised directory layout that packages tasks, handlers, variables, templates, and files together:

\`\`\`
roles/
└── webserver/
    ├── tasks/
    │   └── main.yml
    ├── handlers/
    │   └── main.yml
    ├── templates/
    │   └── nginx.conf.j2
    ├── vars/
    │   └── main.yml
    └── defaults/
        └── main.yml       ← lowest-priority defaults
\`\`\`

Using a role in a playbook:

\`\`\`yaml
- name: Deploy web tier
  hosts: webservers
  roles:
    - role: webserver
      vars:
        http_port: 8080
\`\`\`

## Ansible Collections

Collections bundle roles, modules, plugins, and playbooks into versioned, distributable packages. Install from Ansible Galaxy:

\`\`\`bash
ansible-galaxy collection install community.general
ansible-galaxy collection install ansible.posix
\`\`\`

Use a \`requirements.yml\` to pin versions for reproducibility:

\`\`\`yaml
collections:
  - name: community.general
    version: ">=7.0.0"
  - name: ansible.posix
    version: "1.5.4"
\`\`\`

Then install with:

\`\`\`bash
ansible-galaxy collection install -r requirements.yml
\`\`\``,
              keyIdeas: [
                'Roles are a structured directory layout for reusable automation units',
                '`defaults/main.yml` has the lowest variable precedence — users can override easily',
                'Collections are versioned packages of roles + modules — the modern distribution format',
                'Use `requirements.yml` + `ansible-galaxy install` for reproducible dependency management',
              ],
              topicAtAGlance: {
                refresher: 'A role is a structured folder (tasks/, handlers/, templates/, vars/, defaults/) that packages automation into a reusable unit. Collections are versioned bundles of roles and modules distributed via Ansible Galaxy. `requirements.yml` pins exact versions.',
                analogy: 'A role is like an npm package for infrastructure — it has a defined interface (defaults), internal implementation (tasks), and side effects (handlers). Collections are like npm scoped packages that group related roles under a single versioned release.',
              },
              resources: [
                { resourceType: 'documentation', title: 'Ansible Roles Guide', url: 'https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_reuse_roles.html', sourceLabel: 'Ansible Docs', sortOrder: 0 },
                { resourceType: 'documentation', title: 'Ansible Galaxy', url: 'https://galaxy.ansible.com/', sourceLabel: 'Ansible Galaxy', sortOrder: 1 },
              ],
            },
            {
              title: 'Ansible Vault — Encrypting Secrets',
              contentType: 'text',
              durationMinutes: 15,
              isRequired: true,
              summary: 'Never commit plaintext secrets to Git. Ansible Vault encrypts variables and files at rest using AES-256.',
              body: `## Why Vault?

Ansible playbooks often need secrets — database passwords, API keys, TLS private keys. Vault encrypts them so you can safely commit them to version control.

## Encrypting a Variables File

\`\`\`bash
# Create and encrypt a file
ansible-vault create group_vars/all/vault.yml

# Encrypt an existing file
ansible-vault encrypt group_vars/production/secrets.yml

# View without decrypting to disk
ansible-vault view secrets.yml

# Edit in-place
ansible-vault edit secrets.yml
\`\`\`

The encrypted file looks like:

\`\`\`
$ANSIBLE_VAULT;1.1;AES256
386339323766363...
\`\`\`

## Using Vault Variables

In \`group_vars/all/vault.yml\` (encrypted):
\`\`\`yaml
vault_db_password: "super-secret-password"
\`\`\`

In \`group_vars/all/vars.yml\` (plaintext, committed):
\`\`\`yaml
db_password: "{{ vault_db_password }}"
\`\`\`

This pattern keeps the reference variable in plaintext (searchable in code review) while the actual secret stays encrypted.

## Running Playbooks with Vault

\`\`\`bash
# Prompt for vault password
ansible-playbook site.yml --ask-vault-pass

# Use a password file (good for CI/CD)
ansible-playbook site.yml --vault-password-file ~/.vault_pass

# Use an environment variable
ANSIBLE_VAULT_PASSWORD_FILE=~/.vault_pass ansible-playbook site.yml
\`\`\`

## CI/CD Best Practice

Store the vault password as a CI/CD secret (GitLab CI variable, GitHub Actions secret) and write it to a temporary file at pipeline start. Never log or echo it.`,
              keyIdeas: [
                'Ansible Vault uses AES-256 to encrypt variables files and arbitrary files at rest',
                'The vault/vars split pattern keeps variable names visible while secrets stay encrypted',
                'Use `--vault-password-file` in CI/CD — never `--ask-vault-pass` in automation',
                'Multiple vault IDs allow different passwords for different environments (dev vs prod)',
              ],
            },
          ],
        },
        {
          title: 'Day 2 Lab',
          items: [
            {
              title: 'Deploy a Multi-Tier App with Roles and Vault',
              contentType: 'assignment',
              durationMinutes: 120,
              isRequired: true,
              requiresSubmission: true,
              allowedSubmissionTypes: ['gitlab_url', 'text'],
              submissionInstructions: `Extend your Day 1 work into a role-based, vault-protected deployment of a two-tier app.

**Requirements:**

1. Create two roles: \`webserver\` (Nginx) and \`database\` (PostgreSQL or MySQL)
2. The \`database\` role must use an Ansible Vault-encrypted variable for the DB password
3. The \`webserver\` role must template a config file that includes the DB host/port
4. Your inventory must have at least two groups: \`webservers\` and \`dbservers\`
5. The playbook must run both roles against their respective host groups

**Submit:**
- GitLab repo URL with a README that explains how to run it (including how to supply the vault password)
- Include a \`requirements.yml\` if you used any Galaxy collections`,
            },
          ],
        },
      ],
    },

    {
      trackId: internalTrack.id,
      slug: 'vks-fundamentals',
      title: 'VMware Kubernetes Service (VKS)',
      description: 'Provision, operate, and troubleshoot Kubernetes clusters on VMware infrastructure using VKS.',
      difficulty: 'intermediate',
      estimatedHours: 8,
      isPublished: true,
      createdBy: admin.id,
      tags: ['vks', 'vmware', 'kubernetes', 'tanzu', 'vsphere'],
      modules: [
        {
          title: 'Introduction to VKS',
          items: [
            {
              title: 'What Is VMware Kubernetes Service?',
              contentType: 'youtube_embed',
              url: 'https://www.youtube.com/watch?v=kZBJAPflIMI',
              durationMinutes: 15,
              isRequired: true,
              summary: 'VKS (formerly Tanzu Kubernetes Grid) lets you run enterprise-grade Kubernetes clusters on vSphere without managing the control plane yourself. This topic explains the architecture and how it fits into the Presidio stack.',
              keyIdeas: [
                'VKS deploys conformant Kubernetes clusters directly on vSphere using a Supervisor Cluster',
                'The Supervisor Cluster runs as VMs on ESXi hosts and is managed by vCenter',
                'Workload clusters are the tenant clusters where applications run',
                'Namespaces on the Supervisor map to vSphere namespaces with resource quotas',
                'VKS integrates with NSX-T for networking and vSAN for persistent storage',
              ],
              topicAtAGlance: {
                refresher: 'VKS has two layers: the Supervisor Cluster (managed by VMware, handles lifecycle) and Workload Clusters (where you deploy apps). You interact with workload clusters exactly like standard Kubernetes. The Supervisor exposes a Kubernetes-compatible API for cluster lifecycle management.',
                analogy: 'VKS is like a hotel (Supervisor) that manages individual apartments (Workload Clusters). You live in the apartment and use it like any apartment — you do not manage the building\'s boiler, lifts, or roof. That\'s the hotel\'s job.',
              },
              resources: [
                { resourceType: 'documentation', title: 'VKS Product Documentation', url: 'https://docs.vmware.com/en/VMware-vSphere/index.html', sourceLabel: 'VMware Docs', sortOrder: 0 },
                { resourceType: 'documentation', title: 'Tanzu CLI Reference', url: 'https://docs.vmware.com/en/VMware-Tanzu-CLI/index.html', sourceLabel: 'VMware Docs', sortOrder: 1 },
                { resourceType: 'article', title: 'vSphere with Tanzu Architecture', url: 'https://core.vmware.com/resource/vsphere-tanzu-architecture', sourceLabel: 'VMware Core', sortOrder: 2 },
              ],
            },
            {
              title: 'Workload Domains, Namespaces & Storage Policies',
              contentType: 'text',
              durationMinutes: 20,
              isRequired: true,
              summary: 'How VKS maps vSphere constructs (datacenters, clusters, namespaces) to Kubernetes concepts, and how storage policies control PVC provisioning.',
              body: `## vSphere Namespaces

A vSphere Namespace is the unit of isolation and resource management in VKS. Each namespace maps to a Kubernetes namespace on the Supervisor and enforces:

- **CPU/Memory limits** — hard caps on total resources the namespace can consume
- **Storage quota** — maximum storage consumed across all PVCs
- **VM class bindings** — which VM "t-shirt sizes" workload clusters in this namespace can use

\`\`\`
vCenter
└── Datacenter
    └── vSphere Cluster (Supervisor enabled)
        ├── Namespace: team-platform
        │   ├── Workload Cluster: prod-k8s-01
        │   └── Workload Cluster: staging-k8s-01
        └── Namespace: team-data
            └── Workload Cluster: data-k8s-01
\`\`\`

## VM Classes

VM classes define the CPU/RAM/GPU spec of the nodes in a workload cluster. Common examples:

| Class | vCPU | RAM |
|---|---|---|
| best-effort-small | 2 | 4 GB |
| best-effort-medium | 4 | 8 GB |
| best-effort-large | 4 | 16 GB |
| guaranteed-xlarge | 8 | 32 GB |

"Guaranteed" classes use reservations — the resources are always available. "Best-effort" classes rely on ballooning and swapping under memory pressure.

## Storage Policies

Storage policies in vSphere define how VMs and PVCs are provisioned (datastore, redundancy, IOPS). When a PVC is created in a VKS workload cluster, the storage class maps to a vSphere storage policy:

\`\`\`yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: postgres-data
spec:
  storageClassName: vsan-default-storage-policy
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 50Gi
\`\`\`

The Cloud Native Storage (CNS) plug-in provisions the vSAN object and presents it as a volume to the pod.`,
              keyIdeas: [
                'vSphere Namespaces are the admin-facing isolation unit — they cap CPU, memory, and storage for a team or project',
                'VM classes define the t-shirt sizes available for workload cluster nodes',
                '"Guaranteed" VM classes use reservations; "best-effort" can be impacted under host pressure',
                'Storage classes in Kubernetes map to vSphere storage policies via the CNS plug-in',
              ],
              topicAtAGlance: {
                refresher: 'A vSphere Namespace groups one or more workload clusters under shared resource quotas. VM classes define node sizes. Storage classes map to vSphere storage policies; the CNS plug-in handles PVC provisioning on vSAN or other datastores.',
                analogy: 'vSphere Namespaces are like office suites in a building. Each team gets a suite (namespace) with a fixed number of desks (CPU/RAM quota) and filing cabinets (storage quota). The building manager decides what furniture is available (VM classes) and how documents are archived (storage policies).',
              },
            },
          ],
        },
        {
          title: 'VKS Lab',
          items: [
            {
              title: 'Provision a Workload Cluster and Deploy an Application',
              contentType: 'assignment',
              durationMinutes: 120,
              isRequired: true,
              requiresSubmission: true,
              allowedSubmissionTypes: ['gitlab_url', 'text'],
              submissionInstructions: `Provision a VKS workload cluster and deploy a sample application to it.

**Prerequisites:** Access to the Presidio internal VKS environment (request via #platform-support Slack).

**Steps to complete:**

1. Log in to the Supervisor Cluster using \`kubectl vsphere login\`
2. Create a \`TanzuKubernetesCluster\` manifest in your assigned namespace and apply it
3. Wait for the cluster to reach \`READY\` state and retrieve its kubeconfig
4. Deploy the \`nginx\` Helm chart to the workload cluster in a namespace of your choice
5. Expose it via a LoadBalancer service and verify it responds

**Submit:**
- Your \`TanzuKubernetesCluster\` YAML manifest
- A screenshot showing the cluster in READY state in vCenter or via \`kubectl get tkc\`
- A screenshot or \`curl\` output showing the deployed app responding`,
            },
          ],
        },
        {
          title: 'Day-2 Operations',
          items: [
            {
              title: 'Scaling, Upgrades & Monitoring',
              contentType: 'text',
              durationMinutes: 25,
              isRequired: true,
              summary: 'How to scale workload clusters horizontally, perform in-place Kubernetes version upgrades, and set up basic monitoring with Prometheus and Grafana on VKS.',
              body: `## Scaling a Workload Cluster

Scale the worker node count by editing the \`TanzuKubernetesCluster\` object:

\`\`\`yaml
spec:
  topology:
    workers:
      nodePools:
        - name: workers
          replicas: 5        # was 3 — add two more nodes
          vmClass: best-effort-large
\`\`\`

Apply with \`kubectl apply\` and VKS rolls out new VMs automatically.

## Upgrading Kubernetes Version

1. Check available versions:
\`\`\`bash
kubectl get tanzukubernetesreleases
\`\`\`

2. Edit the TKC spec to the new version:
\`\`\`yaml
spec:
  distribution:
    version: v1.29.0+vmware.1
\`\`\`

VKS performs a rolling upgrade — control plane first, then workers one at a time. Workloads with \`PodDisruptionBudgets\` are respected.

## Monitoring with Prometheus Operator

Deploy via Helm:

\`\`\`bash
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm upgrade --install kube-prometheus-stack prometheus-community/kube-prometheus-stack \\
  --namespace monitoring --create-namespace \\
  --set grafana.adminPassword=changeme
\`\`\`

Access Grafana:
\`\`\`bash
kubectl port-forward -n monitoring svc/kube-prometheus-stack-grafana 3000:80
\`\`\`

Pre-built dashboards for node CPU/memory, pod restarts, and PVC usage are bundled with the stack.`,
              keyIdeas: [
                'Scale workers by editing `spec.topology.workers.nodePools[].replicas` in the TKC object',
                'Kubernetes version upgrades are rolling — control plane upgraded first, then workers',
                'PodDisruptionBudgets are respected during node drain; ensure replicas > 1 for critical workloads',
                'Prometheus Operator + Grafana is the recommended monitoring stack for VKS workload clusters',
              ],
              resources: [
                { resourceType: 'documentation', title: 'TanzuKubernetesCluster API Reference', url: 'https://docs.vmware.com/en/VMware-vSphere/8.0/vsphere-with-tanzu-tkg/GUID-index.html', sourceLabel: 'VMware Docs', sortOrder: 0 },
                { resourceType: 'documentation', title: 'kube-prometheus-stack Helm Chart', url: 'https://github.com/prometheus-community/helm-charts/tree/main/charts/kube-prometheus-stack', sourceLabel: 'GitHub', sortOrder: 1 },
              ],
            },
          ],
        },
      ],
    },

    {
      trackId: internalTrack.id,
      slug: 'openshift-fundamentals',
      title: 'OpenShift Fundamentals',
      description: 'Deploy and manage production workloads on Red Hat OpenShift — understand what makes it different from vanilla Kubernetes and how to work with SCCs, Routes, and S2I.',
      difficulty: 'intermediate',
      estimatedHours: 9,
      isPublished: true,
      createdBy: admin.id,
      tags: ['openshift', 'kubernetes', 'redhat', 'containers', 'devops'],
      modules: [
        {
          title: 'OpenShift Architecture',
          items: [
            {
              title: 'OpenShift vs Kubernetes — What\'s Different?',
              contentType: 'youtube_embed',
              url: 'https://www.youtube.com/watch?v=5dwMrn_RvZM',
              durationMinutes: 14,
              isRequired: true,
              summary: 'OpenShift is an enterprise Kubernetes distribution from Red Hat. This topic explains the key additions: integrated image registry, Routes, SCCs, the `oc` CLI, and the web console.',
              keyIdeas: [
                'OpenShift is a Kubernetes distribution — all kubectl commands work; `oc` adds extras',
                'Routes are OpenShift\'s Ingress abstraction — backed by HAProxy by default',
                'Projects are Kubernetes Namespaces with additional RBAC and quota management',
                'The integrated image registry eliminates the need for an external registry in dev/test',
                'Security Context Constraints (SCCs) are OpenShift\'s Pod Security Policy replacement',
              ],
              topicAtAGlance: {
                refresher: 'OpenShift = Kubernetes + opinionated defaults. Key additions: Projects (namespaces + RBAC), Routes (HAProxy-backed ingress), integrated image registry, Source-to-Image (S2I) build system, and SCCs for pod security. The `oc` CLI extends `kubectl` with OpenShift-specific commands.',
                analogy: 'If Kubernetes is a car engine and chassis, OpenShift is the finished car — same engine, but with a body, dashboard, safety features, and warranty included. You can still open the hood and tweak the engine, but most people just drive it.',
              },
              resources: [
                { resourceType: 'documentation', title: 'OpenShift 4 Documentation', url: 'https://docs.openshift.com/container-platform/4.14/welcome/index.html', sourceLabel: 'Red Hat Docs', sortOrder: 0 },
                { resourceType: 'documentation', title: 'OpenShift vs Kubernetes — Official Comparison', url: 'https://www.redhat.com/en/technologies/cloud-computing/openshift/kubernetes-vs-openshift', sourceLabel: 'Red Hat', sortOrder: 1 },
                { resourceType: 'article', title: 'OpenShift CLI (oc) cheat sheet', url: 'https://developers.redhat.com/cheat-sheets/red-hat-openshift-container-platform', sourceLabel: 'Red Hat Developers', sortOrder: 2 },
              ],
            },
            {
              title: 'Projects, Routes & the Integrated Image Registry',
              contentType: 'text',
              durationMinutes: 20,
              isRequired: true,
              summary: 'How to create and manage Projects, expose applications via Routes, and push images to the OpenShift internal registry.',
              body: `## Projects

A Project is a Kubernetes namespace with extra metadata and an automatic RBAC setup. Creating a project also creates default service accounts and limit ranges.

\`\`\`bash
# Create a new project
oc new-project myapp --description="My application" --display-name="My App"

# Switch projects
oc project myapp

# List all projects you have access to
oc get projects
\`\`\`

## Routes

A Route exposes a service to external traffic via a hostname. The OpenShift Router (HAProxy) watches for Route objects and configures itself automatically.

\`\`\`yaml
apiVersion: route.openshift.io/v1
kind: Route
metadata:
  name: myapp
  namespace: myapp
spec:
  host: myapp.apps.cluster.example.com
  to:
    kind: Service
    name: myapp-service
  port:
    targetPort: 8080
  tls:
    termination: edge           # TLS terminates at the router
    insecureEdgeTerminationPolicy: Redirect
\`\`\`

Or create via CLI:

\`\`\`bash
oc expose service myapp-service --hostname=myapp.apps.cluster.example.com
\`\`\`

## Integrated Image Registry

OpenShift ships with a built-in image registry at \`image-registry.openshift-image-registry.svc\`.

\`\`\`bash
# Log in to the internal registry
docker login -u $(oc whoami) -p $(oc whoami -t) \\
  image-registry.openshift-image-registry.svc:5000

# Tag and push
docker tag myapp:latest image-registry.openshift-image-registry.svc:5000/myapp/myapp:v1
docker push image-registry.openshift-image-registry.svc:5000/myapp/myapp:v1

# Deploy from the internal registry
oc new-app --image-stream=myapp/myapp:v1
\`\`\`

Image streams in OpenShift track image tags and can trigger automatic redeployments when a new image is pushed.`,
              keyIdeas: [
                'Projects automatically create default service accounts, limit ranges, and RBAC bindings',
                'Routes are OpenShift-native Ingress backed by HAProxy — supports edge, passthrough, and re-encrypt TLS',
                'The integrated image registry is accessed at `image-registry.openshift-image-registry.svc:5000`',
                'Image streams watch for tag updates and can trigger automatic rollouts',
              ],
              topicAtAGlance: {
                refresher: 'Projects = namespaces + defaults. Routes expose services externally via HAProxy with built-in TLS options (edge/passthrough/re-encrypt). The integrated registry at `image-registry.openshift-image-registry.svc:5000` is available in every cluster. Image streams trigger rollouts on push.',
                analogy: 'A Route is like a receptionist at a building entrance — it receives visitors (HTTP requests) by name, checks which floor they need (service), and directs them there. TLS termination = the receptionist checks IDs at the door so the tenants inside don\'t have to.',
              },
            },
          ],
        },
        {
          title: 'Deploying on OpenShift',
          items: [
            {
              title: 'Source-to-Image (S2I) and BuildConfigs',
              contentType: 'youtube_embed',
              url: 'https://www.youtube.com/watch?v=flI6zx9wH6M',
              durationMinutes: 16,
              isRequired: true,
              summary: 'S2I is OpenShift\'s build system that turns application source code into a runnable container image without writing a Dockerfile.',
              body: `## What Is S2I?

Source-to-Image (S2I) injects your application source into a **builder image** that knows how to compile and run that type of application. The result is a ready-to-deploy image — no Dockerfile needed.

\`\`\`bash
# Deploy directly from a Git repo (auto-detects language)
oc new-app https://github.com/myorg/myapp.git --name=myapp

# Specify builder image explicitly
oc new-app python:3.11~https://github.com/myorg/myapp.git --name=myapp
\`\`\`

## BuildConfig

A BuildConfig describes how to build an image. OpenShift creates one automatically with \`oc new-app\`:

\`\`\`yaml
apiVersion: build.openshift.io/v1
kind: BuildConfig
metadata:
  name: myapp
spec:
  source:
    type: Git
    git:
      uri: https://github.com/myorg/myapp.git
      ref: main
  strategy:
    type: Source
    sourceStrategy:
      from:
        kind: ImageStreamTag
        name: python:3.11
  output:
    to:
      kind: ImageStreamTag
      name: myapp:latest
  triggers:
    - type: GitHub
      github:
        secret: abc123
    - type: ImageChange
\`\`\`

Triggers fire a new build when the source repo (via webhook) or the builder image changes.`,
              keyIdeas: [
                'S2I builds images from source without a Dockerfile — uses language-specific builder images',
                'BuildConfigs define source, strategy, output, and triggers declaratively',
                'Webhook triggers rebuild on git push; ImageChange triggers rebuild when the builder updates',
                '`oc new-app` auto-detects the language and creates a BuildConfig, DeploymentConfig, and Service',
              ],
              resources: [
                { resourceType: 'documentation', title: 'OpenShift S2I Documentation', url: 'https://docs.openshift.com/container-platform/4.14/openshift_images/using_images/using-s21-images.html', sourceLabel: 'Red Hat Docs', sortOrder: 0 },
                { resourceType: 'article', title: 'S2I on GitHub', url: 'https://github.com/openshift/source-to-image', sourceLabel: 'GitHub', sortOrder: 1 },
              ],
            },
            {
              title: 'Security Context Constraints (SCCs)',
              contentType: 'text',
              durationMinutes: 20,
              isRequired: true,
              summary: 'SCCs are OpenShift\'s pod security mechanism — they control what a pod can and cannot do at the kernel level. Understanding SCCs is essential for running real workloads on OpenShift.',
              body: `## What Are SCCs?

Security Context Constraints (SCCs) are OpenShift cluster-scoped resources that define the security conditions a pod must meet to be admitted. They are OpenShift\'s answer to Kubernetes Pod Security Standards.

OpenShift ships with several built-in SCCs, ordered by privilege level:

| SCC | What it allows |
|---|---|
| **restricted-v2** | No root, no host paths, SELinux enforced — the default |
| **nonroot-v2** | Run as any non-root UID, but not root |
| **anyuid** | Run as any UID including root |
| **privileged** | Full host access — use only for trusted system workloads |
| **hostnetwork** | Access host network stack |

## Why Pods Fail on OpenShift

Most "it works on Kubernetes but not on OpenShift" issues are SCC-related:

\`\`\`
Error: container has runAsNonRoot and image will run as root
\`\`\`

The container image was built to run as root (common in Dockerfiles that don\'t set a \`USER\` instruction).

**Fix option 1** — Use a proper non-root image.

**Fix option 2** — Grant the service account a permissive SCC (least-privilege first):
\`\`\`bash
# Grant anyuid to the default SA in namespace myapp (use sparingly)
oc adm policy add-scc-to-user anyuid -z default -n myapp
\`\`\`

**Fix option 3** — Override the user in the deployment (if your image supports arbitrary UIDs):
\`\`\`yaml
spec:
  securityContext:
    runAsUser: 1000
    runAsGroup: 1000
    fsGroup: 1000
\`\`\`

## Best Practice

1. Build images with a non-root \`USER\` instruction
2. Use \`restricted-v2\` (the default) — it works for well-built images
3. Only escalate to \`anyuid\` or higher for third-party images that cannot be modified
4. Never use \`privileged\` in production unless the workload is a trusted system component (CNI, CSI driver, etc.)`,
              keyIdeas: [
                'SCCs are OpenShift\'s admission control for pod security — they gate every pod creation',
                '`restricted-v2` is the default and is sufficient for well-built, non-root container images',
                'Most failures come from images that run as root — fix the image rather than relaxing the SCC',
                'Grant SCCs to service accounts with `oc adm policy add-scc-to-user` — not to the namespace',
              ],
              topicAtAGlance: {
                refresher: 'SCCs are cluster-scoped resources admitted at pod creation time. The default `restricted-v2` blocks root, host paths, and escalation. Grant `anyuid` sparingly via `oc adm policy add-scc-to-user anyuid -z <serviceaccount> -n <namespace>`. Best practice: fix the image, not the SCC.',
                analogy: 'SCCs are like building security badges. Every visitor (pod) needs a badge (SCC) that grants only the access they need. Most employees (apps) use a standard badge (restricted). Only security guards (system workloads) get the master key (privileged). Giving everyone the master key because one door is locked is not the answer.',
              },
            },
          ],
        },
        {
          title: 'OpenShift Lab',
          items: [
            {
              title: 'Deploy a Full Application Stack on OpenShift',
              contentType: 'assignment',
              durationMinutes: 120,
              isRequired: true,
              requiresSubmission: true,
              allowedSubmissionTypes: ['gitlab_url', 'text'],
              submissionInstructions: `Deploy a two-tier application (frontend + backend) on OpenShift using S2I and expose it via a Route.

**Application:** Use any simple web app with a separate API backend (e.g., a Node.js frontend + a Python/Go API, or a React app + Express backend).

**Requirements:**

1. Create a dedicated Project for your app
2. Deploy the backend using \`oc new-app\` with S2I (or a Dockerfile-based build from your Git repo)
3. Deploy the frontend the same way
4. Expose both via Routes — the frontend Route should be edge-terminated HTTPS
5. Verify the frontend can reach the backend (configure the API URL via a ConfigMap or environment variable)
6. Document any SCC changes you had to make and why

**Submit:**
- GitLab repo URL with your application source and any YAML manifests you created
- A screenshot of the running application accessed via the Route URL
- A brief write-up of what SCC you used and why`,
            },
          ],
        },
      ],
    },
  ];

  for (const c of catalog) {
    const existing = await prisma.course.findUnique({ where: { slug: c.slug } });

    const course = await prisma.course.upsert({
      where: { slug: c.slug },
      update: {
        title: c.title,
        description: c.description,
        difficulty: c.difficulty,
        estimatedHours: c.estimatedHours,
        isPublished: c.isPublished,
        trackId: c.trackId,
      },
      create: {
        slug: c.slug,
        title: c.title,
        description: c.description,
        difficulty: c.difficulty,
        estimatedHours: c.estimatedHours,
        isPublished: c.isPublished,
        trackId: c.trackId,
        createdBy: c.createdBy,
        tags: { create: c.tags.map((tag) => ({ tag })) },
      },
    });

    if (existing) {
      console.log(`  ↳ skipped (already exists): ${c.slug}`);
      continue;
    }

    for (const [mIdx, m] of c.modules.entries()) {
      await createModule(course.id, m, mIdx);
    }

    console.log(`  ✓ created: ${c.slug} (${c.modules.length} modules)`);
  }
}

async function main() {
  for (const u of users) {
    await prisma.user.upsert({
      where: { azureOid: u.azureOid },
      update: {},
      create: { ...u, isActive: true },
    });
  }
  console.log('✅ Users seeded\n');

  await seedCourses();
  console.log('\n✅ Courses seeded\n');
  console.log('─'.repeat(60));

  const SECRET_KEY = process.env.NEXTAUTH_SECRET ?? 'dev-secret-change-me';
  for (const u of users) {
    const token = jwt.sign(
      { sub: u.azureOid, email: u.email, name: u.displayName },
      SECRET_KEY,
      { expiresIn: '7d' },
    );
    console.log(`\n${u.role.toUpperCase()} — ${u.email}`);
    console.log(`Bearer ${token}`);
  }

  console.log('\n' + '─'.repeat(60));
  console.log('\nTest:\n');
  console.log(`curl -H "Authorization: Bearer <token>" http://localhost:4000/api/users/me`);
  console.log(`curl -X POST http://localhost:4000/api/auth/dev-login -H "Content-Type: application/json" -d '{"email":"admin@presidio.com"}'`);
}

main().catch(console.error).finally(() => prisma.$disconnect());
