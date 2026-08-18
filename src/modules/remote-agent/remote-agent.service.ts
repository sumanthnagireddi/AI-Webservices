import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChatOpenAI } from '@langchain/openai';
import { AIMessageChunk, HumanMessage, SystemMessage } from '@langchain/core/messages';
import { RemoteAgentChatDto, RemoteAgentProvider } from './dto/remote-agent-chat.dto';

type ProviderConfig = {
  provider: Exclude<RemoteAgentProvider, RemoteAgentProvider.Auto>;
  baseUrl: string;
  apiKey: string;
  model: string;
};

type ProviderStatus = {
  provider: ProviderConfig['provider'];
  configured: boolean;
  baseUrl: string;
  model: string;
};

@Injectable()
export class RemoteAgentService {
  private readonly defaultProvider: RemoteAgentProvider;
  private readonly defaultSystemPrompt: string;

  constructor(private readonly configService: ConfigService) {
    this.defaultProvider =
      (this.configService.get<RemoteAgentProvider>('FREE_AGENT_PROVIDER') ??
        RemoteAgentProvider.Auto) as RemoteAgentProvider;
    this.defaultSystemPrompt =
      this.configService.get<string>('FREE_AGENT_SYSTEM_PROMPT') ??
      'You are a helpful, concise AI assistant. Answer clearly and keep the response practical.';
  }

  async chat(request: RemoteAgentChatDto) {
    const providerConfig = this.resolveProvider(request.provider);
    const model = this.createModel(providerConfig, request);

    const response = await model.invoke([
      new SystemMessage(request.systemPrompt ?? this.defaultSystemPrompt),
      new HumanMessage(request.message),
    ]);

    return {
      provider: providerConfig.provider,
      model: request.model ?? providerConfig.model,
      content: this.normalizeContent(response.content),
      usage: response.usage_metadata ?? null,
    };
  }

  async *chatStream(request: RemoteAgentChatDto): AsyncGenerator<string> {
    const providerConfig = this.resolveProvider(request.provider);
    const model = this.createModel(providerConfig, request);

    const stream = await model.stream([
      new SystemMessage(request.systemPrompt ?? this.defaultSystemPrompt),
      new HumanMessage(request.message),
    ]);

    for await (const chunk of stream) {
      if (chunk instanceof AIMessageChunk) {
        yield this.normalizeContent(chunk.content);
        continue;
      }

      yield this.normalizeContent((chunk as { content?: unknown }).content);
    }
  }

  listProviders() {
    return this.getProviderStatuses();
  }

  private resolveProvider(requestedProvider?: RemoteAgentProvider): ProviderConfig {
    const preferredProvider = requestedProvider ?? this.defaultProvider;

    if (
      preferredProvider === RemoteAgentProvider.Auto ||
      preferredProvider === undefined
    ) {
      const huggingFace = this.readHuggingFaceConfig();
      if (huggingFace) {
        return huggingFace;
      }

      const nvidia = this.readNvidiaConfig();
      if (nvidia) {
        return nvidia;
      }

      throw new ServiceUnavailableException(
        'No AI provider is configured. Set HF_TOKEN or HF_API_KEY for Hugging Face, or NVIDIA_API_KEY for NVIDIA.',
      );
    }

    if (preferredProvider === RemoteAgentProvider.HuggingFace) {
      const huggingFace = this.readHuggingFaceConfig();
      if (!huggingFace) {
        throw new ServiceUnavailableException(
          'Hugging Face is selected but HF_TOKEN or HF_API_KEY is missing.',
        );
      }
      return huggingFace;
    }

    const nvidia = this.readNvidiaConfig();
    if (!nvidia) {
      throw new ServiceUnavailableException(
        'NVIDIA is selected but NVIDIA_API_KEY is missing.',
      );
    }
    return nvidia;
  }

  private createModel(providerConfig: ProviderConfig, request: RemoteAgentChatDto) {
    return new ChatOpenAI({
      apiKey: providerConfig.apiKey,
      model: request.model ?? providerConfig.model,
      temperature: this.normalizeTemperature(request.temperature),
      maxTokens: request.maxTokens,
      configuration: {
        baseURL: providerConfig.baseUrl,
      },
    });
  }

  private readHuggingFaceConfig(): ProviderConfig | null {
    const apiKey =
      this.configService.get<string>('HF_TOKEN') ??
      this.configService.get<string>('HF_API_KEY') ??
      '';

    if (!apiKey) {
      return null;
    }

    return {
      provider: RemoteAgentProvider.HuggingFace,
      baseUrl: 'https://router.huggingface.co/v1',
      apiKey,
      model:
        this.configService.get<string>('HF_MODEL') ??
        'deepseek-ai/DeepSeek-V3-0324',
    };
  }

  private readNvidiaConfig(): ProviderConfig | null {
    const apiKey =
      this.configService.get<string>('NVIDIA_API_KEY') ??
      this.configService.get<string>('NVIDIA') ??
      '';

    if (!apiKey) {
      return null;
    }

    return {
      provider: RemoteAgentProvider.Nvidia,
      baseUrl: 'https://integrate.api.nvidia.com/v1',
      apiKey,
      model:
        this.configService.get<string>('NVIDIA_MODEL') ??
        'meta/llama-3.3-70b-instruct',
    };
  }

  private getProviderStatuses(): ProviderStatus[] {
    const huggingFace = this.readHuggingFaceConfig();
    const nvidia = this.readNvidiaConfig();

    return [
      {
        provider: RemoteAgentProvider.HuggingFace,
        configured: Boolean(huggingFace),
        baseUrl: huggingFace?.baseUrl ?? 'https://router.huggingface.co/v1',
        model: huggingFace?.model ?? 'deepseek-ai/DeepSeek-V3-0324',
      },
      {
        provider: RemoteAgentProvider.Nvidia,
        configured: Boolean(nvidia),
        baseUrl: nvidia?.baseUrl ?? 'https://integrate.api.nvidia.com/v1',
        model: nvidia?.model ?? 'meta/llama-3.3-70b-instruct',
      },
    ];
  }

  private normalizeContent(content: unknown): string {
    if (typeof content === 'string') {
      return content;
    }

    if (Array.isArray(content)) {
      return content
        .map((part) =>
          typeof part === 'string'
            ? part
            : typeof part === 'object' && part !== null && 'text' in part
              ? String((part as { text?: unknown }).text ?? '')
              : JSON.stringify(part),
        )
        .join('');
    }

    return JSON.stringify(content);
  }

  private normalizeTemperature(temperature?: number): number {
    if (temperature === undefined || Number.isNaN(temperature)) {
      return 0.2;
    }

    return Math.min(2, Math.max(0, temperature));
  }
}
