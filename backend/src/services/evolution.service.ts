/**
 * Serviço de comunicação com Evolution API
 * Responsável por enviar mensagens WhatsApp
 */

const EVOLUTION_API_URL = process.env.EVOLUTION_API_URL || 'http://localhost:8085';
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY || '';
const EVOLUTION_INSTANCE = process.env.EVOLUTION_INSTANCE || 'fincontrol';

export const EvolutionService = {
  /**
   * Enviar mensagem de texto para um número WhatsApp
   */
  async sendTextMessage(to: string, text: string): Promise<boolean> {
    try {
      // Garantir que o número está no formato correto (sem @s.whatsapp.net)
      const number = to.replace('@s.whatsapp.net', '');

      const url = `${EVOLUTION_API_URL}/message/sendText/${EVOLUTION_INSTANCE}`;
      const payload = {
        number: `${number}@s.whatsapp.net`,
        text: text
      };

      console.log('[EvolutionService] Enviando mensagem:');
      console.log('  - URL:', url);
      console.log('  - Para:', payload.number);
      console.log('  - Texto:', text.substring(0, 50) + (text.length > 50 ? '...' : ''));

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': EVOLUTION_API_KEY
        },
        body: JSON.stringify(payload)
      });

      const responseData = await response.text();

      console.log('[EvolutionService] Resposta da API:');
      console.log('  - Status:', response.status);
      console.log('  - OK:', response.ok);
      console.log('  - Response:', responseData);

      if (!response.ok) {
        console.error('[EvolutionService] Erro ao enviar mensagem:', responseData);
        return false;
      }

      console.log('[EvolutionService] Mensagem enviada com sucesso!');
      return true;
    } catch (error) {
      console.error('[EvolutionService] Erro ao enviar mensagem:', error);
      return false;
    }
  },

  /**
   * Verificar se a instância está conectada
   */
  async checkConnection(): Promise<boolean> {
    try {
      const response = await fetch(`${EVOLUTION_API_URL}/instance/connectionState/${EVOLUTION_INSTANCE}`, {
        headers: {
          'apikey': EVOLUTION_API_KEY
        }
      });

      if (!response.ok) {
        return false;
      }

      const data: any = await response.json();
      return data.instance?.state === 'open';
    } catch (error) {
      console.error('[EvolutionService] Erro ao verificar conexão:', error);
      return false;
    }
  }
};
