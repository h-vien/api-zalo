import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { AuthService } from './../src/auth/auth.service';
import { ZaloService } from './../src/zalo/zalo.service';

describe('Zalo Message (e2e)', () => {
  let app: INestApplication;
  let authMock: Partial<AuthService>;
  let zaloMock: Partial<ZaloService>;

  beforeAll(async () => {
    authMock = {
      getUserFromAccessToken: jest.fn(async (token: string) => {
        if (token === 'valid-token') return { id: 'test-user' } as any;
        throw new Error('invalid');
      }),
    };

    zaloMock = {
      sendMessageToConversation: jest.fn(async (conversationId: string, accountId: string, content: string) => ({
        ok: true,
        conversationId,
        accountId,
        content,
      })),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AuthService)
      .useValue(authMock)
      .overrideProvider(ZaloService)
      .useValue(zaloMock)
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const endpoint = '/zalo/message';
  const validPayload = {
    conversationId: '4125077312390258304',
    accountId: '476836317322035233',
    type: 'webchat',
    accountType: 'zalouser',
    senderId: '476836317322035233',
    content: 'asdasd',
  };

  it('rejects missing auth (401)', async () => {
    await request(app.getHttpServer()).post(endpoint).send(validPayload).expect(401);
  });

  it('rejects invalid token (401)', async () => {
    await request(app.getHttpServer())
      .post(endpoint)
      .set('Authorization', 'Bearer invalid-token')
      .send(validPayload)
      .expect(401);
  });

  it('validates payload (400)', async () => {
    await request(app.getHttpServer())
      .post(endpoint)
      .set('Authorization', 'Bearer valid-token')
      .send({ ...validPayload, content: '' })
      .expect(400);
  });

  it('succeeds with valid data (200)', async () => {
    const res = await request(app.getHttpServer())
      .post(endpoint)
      .set('Authorization', 'Bearer valid-token')
      .send(validPayload)
      .expect(201);
    expect(res.body).toMatchObject({ ok: true, conversationId: validPayload.conversationId });
    expect((zaloMock.sendMessageToConversation as jest.Mock).mock.calls[0][0]).toBe(validPayload.conversationId);
  });

  it('propagates service errors (500)', async () => {
    (zaloMock.sendMessageToConversation as jest.Mock).mockRejectedValueOnce(new Error('boom'));
    await request(app.getHttpServer())
      .post(endpoint)
      .set('Authorization', 'Bearer valid-token')
      .send(validPayload)
      .expect(500);
  });
});


