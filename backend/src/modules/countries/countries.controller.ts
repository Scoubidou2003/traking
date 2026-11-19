import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { I18nContext } from 'nestjs-i18n';
import { Public } from '../../common/decorators/public.decorator';
import { CountriesService } from './countries.service';

@ApiTags('Countries')
@Controller('countries')
export class CountriesController {
  constructor(private readonly countries: CountriesService) {}

  @Public()
  @Get()
  @Header('Cache-Control', 'public, max-age=86400')
  @ApiOperation({
    summary:
      'All countries with calling code, trunk prefix, postal-code usage, currency and time zone',
  })
  @ApiQuery({ name: 'lang', required: false, enum: ['fr', 'en'] })
  list(@Query('lang') lang?: string) {
    return this.countries.list(lang ?? I18nContext.current()?.lang);
  }
}
