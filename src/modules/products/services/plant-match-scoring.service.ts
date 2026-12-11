import { Injectable } from '@nestjs/common';
import { LightRequirement, ProductType } from '../../../common/enums/database.enums';
import { DEFAULT_PET_WARNING_MESSAGE, RECOMMENDED_PLANTS_LIMIT } from '../products.constants';

/**
 * Dữ liệu đầu vào tối thiểu của một cây ứng viên cho `PlantMatchScoringService` (`T-112`, `BR-010`).
 */
export interface PlantScoringCandidate {
  id: string;
  productType: ProductType;
  isActive: boolean;
  categoryIsActive?: boolean;
  stock: number;
  lightRequirement: LightRequirement | null;
  wateringIntervalDays: number | null;
  isPetFriendly: boolean | null;
  toxicityNote: string | null;
  avgRating: number;
  createdAt: Date;
}

/**
 * Điều kiện không gian sống của người dùng (`POST /api/v1/products/recommend`, `FR-014`, `BR-010`).
 */
export interface PlantMatchCriteria {
  lightRequirement: LightRequirement;
  hasPets: boolean;
  wateringIntervalDays: number;
}

/**
 * Kết quả chấm điểm & giải thích cho từng cây phù hợp (`BR-010`).
 */
export interface PlantMatchResult<T extends PlantScoringCandidate = PlantScoringCandidate> {
  plant: T;
  matchScore: number;
  reasons: string[];
  warnings: string[];
}

/**
 * Bảng lookup đổi từ enum sang số
 */
const LIGHT_LEVEL: Record<LightRequirement, number> = {
  LOW_LIGHT: 1,
  MEDIUM_LIGHT: 2,
  BRIGHT_LIGHT: 3,
};

/**
 * Pure Domain Service chấm điểm & xếp hạng gợi ý cây cảnh theo không gian sống
 * (`T-112`, `FR-014`, `BR-010`, `US-10`, `docs/architecture/architecture.md` mục 4).
 */
@Injectable()
export class PlantMatchScoringService {
  /**
   * Lọc cứng và chấm điểm một cây ứng viên trên thang 100 (`BR-010`).
   * Trả về `null` nếu cây không đủ điều kiện lọc cứng hoặc `matchScore === 0`.
   */
  scorePlant(
    plant: PlantScoringCandidate,
    criteria: PlantMatchCriteria,
  ): Omit<PlantMatchResult, 'plant'> | null {
    if (
      plant.productType !== ProductType.PLANT ||
      plant.isActive !== true ||
      plant.categoryIsActive === false ||
      plant.stock <= 0 ||
      (criteria.hasPets === true && plant.isPetFriendly !== true) ||
      plant.lightRequirement === null ||
      plant.wateringIntervalDays === null
    ) {
      return null;
    }
    // Chấm điểm cho mục ánh sáng (tối đa 60đ)
    const lightMatchingScore =
      60 -
      Math.abs(LIGHT_LEVEL[plant.lightRequirement] - LIGHT_LEVEL[criteria.lightRequirement]) * 30;

    // Chấm điểm cho mục chu kỳ tưới (tối đa 40đ)
    const wateringIntervalDaysDiff = Math.abs(
      plant.wateringIntervalDays - criteria.wateringIntervalDays,
    );
    const wateringMatchingScore =
      wateringIntervalDaysDiff <= 1 ? 40 : wateringIntervalDaysDiff > 3 ? 0 : 20;

    const reasons: string[] = [];
    const warnings: string[] = [];

    reasons.push(
      lightMatchingScore === 60
        ? 'Phù hợp ánh sáng'
        : lightMatchingScore === 30
          ? 'Ánh sáng tương đối phù hợp'
          : 'Không khuyến nghị cho ánh sáng yêu cầu',
    );
    reasons.push(
      wateringMatchingScore === 40
        ? 'Chu kỳ tưới phù hợp'
        : wateringMatchingScore === 20
          ? 'Chu kỳ tưới tương đối phù hợp'
          : 'Không khuyến nghị cho chu kỳ tưới hiện tại',
    );

    const matchScore = lightMatchingScore + wateringMatchingScore;
    if (matchScore === 0) {
      return null;
    }

    if (criteria.hasPets === false && plant.isPetFriendly === false) {
      warnings.push(plant.toxicityNote?.trim() || DEFAULT_PET_WARNING_MESSAGE);
    }

    return {
      matchScore,
      warnings,
      reasons,
    };
  }

  /**
   * Hàm so sánh tie-break: `matchScore DESC`, `avgRating DESC`, `createdAt DESC` (`BR-010`).
   */
  compareMatches(a: PlantMatchResult, b: PlantMatchResult): number {
    return (
      b.matchScore - a.matchScore ||
      b.plant.avgRating - a.plant.avgRating ||
      b.plant.createdAt.getTime() - a.plant.createdAt.getTime()
    );
  }

  /**
   * Chấm điểm, loại `matchScore === 0`, sắp xếp tie-break và cắt tối đa `limit` (mặc định 10) cây (`BR-010`).
   */
  rankPlants<T extends PlantScoringCandidate>(
    candidates: T[],
    criteria: PlantMatchCriteria,
    limit?: number,
  ): PlantMatchResult<T>[] {
    return candidates
      .flatMap((candidate) => {
        const score = this.scorePlant(candidate, criteria);

        if (score === null) return [];

        return [{ plant: candidate, ...score }];
      })
      .sort((a, b) => this.compareMatches(a, b))
      .slice(0, limit ?? RECOMMENDED_PLANTS_LIMIT);
  }
}
