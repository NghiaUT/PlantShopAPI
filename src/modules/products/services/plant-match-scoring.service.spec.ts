import { LightRequirement, ProductType } from '../../../common/enums/database.enums';
import { DEFAULT_PET_WARNING_MESSAGE, RECOMMENDED_PLANTS_LIMIT } from '../products.constants';
import {
  type PlantMatchCriteria,
  type PlantMatchResult,
  PlantMatchScoringService,
  type PlantScoringCandidate,
} from './plant-match-scoring.service';

function createCandidate(overrides: Partial<PlantScoringCandidate> = {}): PlantScoringCandidate {
  return {
    id: '30000000-0000-4000-8000-000000000001',
    productType: ProductType.PLANT,
    isActive: true,
    categoryIsActive: true,
    stock: 10,
    lightRequirement: LightRequirement.MEDIUM_LIGHT,
    wateringIntervalDays: 5,
    isPetFriendly: true,
    toxicityNote: null,
    avgRating: 4.5,
    createdAt: new Date('2026-12-10T02:00:00.000Z'),
    ...overrides,
  };
}

function createCriteria(overrides: Partial<PlantMatchCriteria> = {}): PlantMatchCriteria {
  return {
    lightRequirement: LightRequirement.MEDIUM_LIGHT,
    hasPets: false,
    wateringIntervalDays: 5,
    ...overrides,
  };
}

describe('PlantMatchScoringService (T-112, BR-010)', () => {
  const service = new PlantMatchScoringService();

  describe('Lọc cứng (Hard Filters)', () => {
    it.each([
      {
        name: 'productType = POT',
        candidate: createCandidate({ productType: ProductType.POT }),
        criteria: createCriteria(),
      },
      {
        name: 'productType = SOIL_FERTILIZER',
        candidate: createCandidate({ productType: ProductType.SOIL_FERTILIZER }),
        criteria: createCriteria(),
      },
      {
        name: 'productType = MEDICINE',
        candidate: createCandidate({ productType: ProductType.MEDICINE }),
        criteria: createCriteria(),
      },
      {
        name: 'isActive = false',
        candidate: createCandidate({ isActive: false }),
        criteria: createCriteria(),
      },
      {
        name: 'categoryIsActive = false',
        candidate: createCandidate({ categoryIsActive: false }),
        criteria: createCriteria(),
      },
      {
        name: 'stock = 0',
        candidate: createCandidate({ stock: 0 }),
        criteria: createCriteria(),
      },
      {
        name: 'stock < 0',
        candidate: createCandidate({ stock: -1 }),
        criteria: createCriteria(),
      },
      {
        name: 'lightRequirement = null',
        candidate: createCandidate({ lightRequirement: null }),
        criteria: createCriteria(),
      },
      {
        name: 'wateringIntervalDays = null',
        candidate: createCandidate({ wateringIntervalDays: null }),
        criteria: createCriteria(),
      },
      {
        name: 'hasPets = true và isPetFriendly = false (test-plan.md §2.1)',
        candidate: createCandidate({ isPetFriendly: false }),
        criteria: createCriteria({ hasPets: true }),
      },
      {
        name: 'hasPets = true và isPetFriendly = null',
        candidate: createCandidate({ isPetFriendly: null }),
        criteria: createCriteria({ hasPets: true }),
      },
    ])('nên loại bỏ ứng viên khi $name', ({ candidate, criteria }) => {
      expect(service.scorePlant(candidate, criteria)).toBeNull();
    });

    it('nên chấp nhận ứng viên hợp lệ với categoryIsActive = undefined và hasPets = true + isPetFriendly = true', () => {
      const candidate = createCandidate({ categoryIsActive: undefined, isPetFriendly: true });
      const result = service.scorePlant(candidate, createCriteria({ hasPets: true }));

      expect(result).not.toBeNull();
      expect(result?.matchScore).toBe(100);
    });
  });

  describe('Chấm điểm ánh sáng & chu kỳ tưới (Table-Driven)', () => {
    it.each([
      {
        plantLight: LightRequirement.LOW_LIGHT,
        userLight: LightRequirement.LOW_LIGHT,
        expectedLightScore: 60,
        expectedReason: 'Phù hợp ánh sáng',
      },
      {
        plantLight: LightRequirement.MEDIUM_LIGHT,
        userLight: LightRequirement.MEDIUM_LIGHT,
        expectedLightScore: 60,
        expectedReason: 'Phù hợp ánh sáng',
      },
      {
        plantLight: LightRequirement.BRIGHT_LIGHT,
        userLight: LightRequirement.BRIGHT_LIGHT,
        expectedLightScore: 60,
        expectedReason: 'Phù hợp ánh sáng',
      },
      {
        plantLight: LightRequirement.LOW_LIGHT,
        userLight: LightRequirement.MEDIUM_LIGHT,
        expectedLightScore: 30,
        expectedReason: 'Ánh sáng tương đối phù hợp',
      },
      {
        plantLight: LightRequirement.MEDIUM_LIGHT,
        userLight: LightRequirement.LOW_LIGHT,
        expectedLightScore: 30,
        expectedReason: 'Ánh sáng tương đối phù hợp',
      },
      {
        plantLight: LightRequirement.MEDIUM_LIGHT,
        userLight: LightRequirement.BRIGHT_LIGHT,
        expectedLightScore: 30,
        expectedReason: 'Ánh sáng tương đối phù hợp',
      },
      {
        plantLight: LightRequirement.BRIGHT_LIGHT,
        userLight: LightRequirement.MEDIUM_LIGHT,
        expectedLightScore: 30,
        expectedReason: 'Ánh sáng tương đối phù hợp',
      },
      {
        plantLight: LightRequirement.LOW_LIGHT,
        userLight: LightRequirement.BRIGHT_LIGHT,
        expectedLightScore: 0,
        expectedReason: 'Không khuyến nghị cho ánh sáng yêu cầu',
      },
      {
        plantLight: LightRequirement.BRIGHT_LIGHT,
        userLight: LightRequirement.LOW_LIGHT,
        expectedLightScore: 0,
        expectedReason: 'Không khuyến nghị cho ánh sáng yêu cầu',
      },
    ])(
      'ánh sáng plant=$plantLight vs user=$userLight -> +$expectedLightScore điểm',
      ({ plantLight, userLight, expectedLightScore, expectedReason }) => {
        const candidate = createCandidate({
          lightRequirement: plantLight,
          wateringIntervalDays: 5,
        });
        const criteria = createCriteria({
          lightRequirement: userLight,
          wateringIntervalDays: 5,
        });

        const result = service.scorePlant(candidate, criteria);
        expect(result).not.toBeNull();
        expect(result?.matchScore).toBe(expectedLightScore + 40);
        expect(result?.reasons).toContain(expectedReason);
      },
    );

    it.each([
      {
        plantDays: 5,
        userDays: 5,
        expectedWateringScore: 40,
        expectedReason: ['Phù hợp ánh sáng', 'Chu kỳ tưới phù hợp'],
      },
      {
        plantDays: 4,
        userDays: 5,
        expectedWateringScore: 40,
        expectedReason: ['Phù hợp ánh sáng', 'Chu kỳ tưới phù hợp'],
      },
      {
        plantDays: 6,
        userDays: 5,
        expectedWateringScore: 40,
        expectedReason: ['Phù hợp ánh sáng', 'Chu kỳ tưới phù hợp'],
      },
      {
        plantDays: 3,
        userDays: 5,
        expectedWateringScore: 20,
        expectedReason: ['Phù hợp ánh sáng', 'Chu kỳ tưới tương đối phù hợp'],
      },
      {
        plantDays: 8,
        userDays: 5,
        expectedWateringScore: 20,
        expectedReason: ['Phù hợp ánh sáng', 'Chu kỳ tưới tương đối phù hợp'],
      },
      {
        plantDays: 1,
        userDays: 5,
        expectedWateringScore: 0,
        expectedReason: ['Phù hợp ánh sáng', 'Không khuyến nghị cho chu kỳ tưới hiện tại'],
      },
      {
        plantDays: 15,
        userDays: 5,
        expectedWateringScore: 0,
        expectedReason: ['Phù hợp ánh sáng', 'Không khuyến nghị cho chu kỳ tưới hiện tại'],
      },
    ])(
      'chu kỳ tưới plant=$plantDays vs user=$userDays -> +$expectedWateringScore điểm',
      ({ plantDays, userDays, expectedWateringScore, expectedReason }) => {
        const candidate = createCandidate({
          lightRequirement: LightRequirement.MEDIUM_LIGHT,
          wateringIntervalDays: plantDays,
        });
        const criteria = createCriteria({
          lightRequirement: LightRequirement.MEDIUM_LIGHT,
          wateringIntervalDays: userDays,
        });

        const result = service.scorePlant(candidate, criteria);
        expect(result).not.toBeNull();
        expect(result?.matchScore).toBe(60 + expectedWateringScore);
        expect(result?.reasons).toEqual(expectedReason);
      },
    );

    it('nên loại bỏ cây có matchScore === 0 (lệch 2 bậc ánh sáng và lệch >= 4 ngày tưới)', () => {
      const candidate = createCandidate({
        lightRequirement: LightRequirement.LOW_LIGHT,
        wateringIntervalDays: 1,
      });
      const criteria = createCriteria({
        lightRequirement: LightRequirement.BRIGHT_LIGHT,
        wateringIntervalDays: 5,
      });

      expect(service.scorePlant(candidate, criteria)).toBeNull();
      expect(service.rankPlants([candidate], criteria)).toEqual([]);
    });
  });

  describe('Tie-break, giới hạn 10 & warnings', () => {
    it('nên sắp xếp tie-break theo matchScore DESC, avgRating DESC, createdAt DESC', () => {
      const makeMatch = (
        id: string,
        matchScore: number,
        avgRating: number,
        createdAt: string,
      ): PlantMatchResult => ({
        plant: createCandidate({ id, avgRating, createdAt: new Date(createdAt) }),
        matchScore,
        reasons: [],
        warnings: [],
      });

      const highScore = makeMatch('high-score', 100, 3.0, '2026-12-01T00:00:00.000Z');
      const midScoreHighRating = makeMatch('mid-high-rating', 80, 4.9, '2026-12-01T00:00:00.000Z');
      const midScoreNewer = makeMatch('mid-newer', 80, 4.5, '2026-12-10T00:00:00.000Z');
      const midScoreOlder = makeMatch('mid-older', 80, 4.5, '2026-12-05T00:00:00.000Z');
      const midScoreSame = makeMatch('mid-same', 80, 4.5, '2026-12-05T00:00:00.000Z');

      expect(service.compareMatches(midScoreOlder, midScoreSame)).toBe(0);

      const sorted = [midScoreOlder, midScoreHighRating, midScoreNewer, highScore].sort((a, b) =>
        service.compareMatches(a, b),
      );
      expect(sorted.map((item) => item.plant.id)).toEqual([
        'high-score',
        'mid-high-rating',
        'mid-newer',
        'mid-older',
      ]);
    });

    it('nên trả tối đa 10 cây từ 15 cây thỏa mãn (cùng cây không hợp lệ & matchScore = 0 bị loại)', () => {
      const criteria = createCriteria({
        lightRequirement: LightRequirement.MEDIUM_LIGHT,
        hasPets: false,
        wateringIntervalDays: 5,
      });

      const candidates: PlantScoringCandidate[] = [
        createCandidate({
          id: 'ineligible-stock-0',
          stock: 0,
          lightRequirement: LightRequirement.MEDIUM_LIGHT,
          wateringIntervalDays: 5,
        }),
        createCandidate({
          id: 'score-zero',
          lightRequirement: LightRequirement.BRIGHT_LIGHT,
          wateringIntervalDays: 1,
        }),
        ...Array.from({ length: 15 }, (_, idx) => {
          const day = String(idx + 1).padStart(2, '0');
          return createCandidate({
            id: `plant-${idx + 1}`,
            lightRequirement: idx < 5 ? LightRequirement.MEDIUM_LIGHT : LightRequirement.LOW_LIGHT,
            wateringIntervalDays: idx % 2 === 0 ? 5 : 3,
            avgRating: Number(((idx % 5) + 0.5).toFixed(1)),
            createdAt: new Date(`2026-12-${day}T00:00:00.000Z`),
          });
        }),
      ];

      const top10 = service.rankPlants(candidates, criteria);
      expect(top10).toHaveLength(RECOMMENDED_PLANTS_LIMIT);
      expect(top10.every((item) => item.matchScore > 0)).toBe(true);
      expect(top10.some((item) => item.plant.id === 'ineligible-stock-0')).toBe(false);
      expect(top10.some((item) => item.plant.id === 'score-zero')).toBe(false);

      for (let i = 1; i < top10.length; i++) {
        expect(service.compareMatches(top10[i - 1], top10[i])).toBeLessThanOrEqual(0);
      }

      expect(service.rankPlants(candidates, criteria, 3)).toHaveLength(3);
    });

    it.each([
      {
        name: 'hasPets = false, isPetFriendly = false, có toxicityNote -> dùng toxicityNote đã trim',
        isPetFriendly: false,
        toxicityNote: '  Nhựa cây có thể gây kích ứng nhẹ.  ',
        expectedWarnings: ['Nhựa cây có thể gây kích ứng nhẹ.'],
      },
      {
        name: 'hasPets = false, isPetFriendly = false, toxicityNote = null -> fallback DEFAULT_PET_WARNING_MESSAGE',
        isPetFriendly: false,
        toxicityNote: null,
        expectedWarnings: [DEFAULT_PET_WARNING_MESSAGE],
      },
      {
        name: 'hasPets = false, isPetFriendly = false, toxicityNote chỉ có khoảng trắng -> fallback DEFAULT_PET_WARNING_MESSAGE',
        isPetFriendly: false,
        toxicityNote: '   ',
        expectedWarnings: [DEFAULT_PET_WARNING_MESSAGE],
      },
      {
        name: 'hasPets = false, isPetFriendly = true -> warnings rỗng',
        isPetFriendly: true,
        toxicityNote: 'Ghi chú bất kỳ',
        expectedWarnings: [],
      },
    ])('nên xử lý warnings đúng: $name', ({ isPetFriendly, toxicityNote, expectedWarnings }) => {
      const candidate = createCandidate({ isPetFriendly, toxicityNote });
      const result = service.scorePlant(candidate, createCriteria({ hasPets: false }));

      expect(result).not.toBeNull();
      expect(result?.warnings).toEqual(expectedWarnings);
    });
  });
});
