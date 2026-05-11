import { QueryRouterService } from './query-router.service';

describe('QueryRouterService', () => {
  it('should route profile fact questions to profile_fact', () => {
    const service = new QueryRouterService();
    const result = service.route('我今年多大了？');

    expect(result.labels).toContain('profile_fact');
  });

  it('should route image-related questions to multimodal', () => {
    const service = new QueryRouterService();
    const result = service.route('你还记得那张图和截图里的内容吗？');

    expect(result.labels).toContain('multimodal');
  });
});
