import { Type, applyDecorators } from '@/server/core/nest';
import {
  ApiExtraModels,
  ApiOkResponse,
  ApiProperty,
  getSchemaPath,
} from '@/server/openapi/decorators';

/**
 * The counters that accompany every list response.
 *
 * The API returns them flat alongside `data` rather than nested under `meta`,
 * and sends no page count — derive it as `ceil(total / limit)`.
 */
export class PaginationMetaDto {
  @ApiProperty({ description: 'Rows matching the filter, across all pages.', example: 137 })
  total: number;

  @ApiProperty({ description: '1-based page number.', example: 1 })
  page: number;

  @ApiProperty({ description: 'Page size actually applied, after clamping.', example: 10 })
  limit: number;
}

/**
 * Documents a paginated `{ data, total, page, limit }` response for `model`.
 *
 * Swagger cannot express a generic, so the envelope is composed here instead of
 * declaring a `PaginatedXDto` class per entity — one decorator keeps all list
 * endpoints describing the identical shape.
 *
 *   @ApiPaginatedResponse(UserDto, 'Accounts, newest first.')
 */
export const ApiPaginatedResponse = <TModel extends Type<unknown>>(
  model: TModel,
  description?: string
): MethodDecorator =>
  applyDecorators(
    ApiExtraModels(PaginationMetaDto, model),
    ApiOkResponse({
      description: description ?? `Paginated ${model.name} results.`,
      schema: {
        allOf: [
          { $ref: getSchemaPath(PaginationMetaDto) },
          {
            properties: {
              data: { type: 'array', items: { $ref: getSchemaPath(model) } },
            },
            required: ['data'],
          },
        ],
      },
    })
  );
