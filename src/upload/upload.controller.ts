import { Controller, Get } from '@nestjs/common';

@Controller('upload')
export class UploadController {
  @Get()
  getUploadStatus(): { status: string } {
    return {
      status: 'ok',
    };
  }
}