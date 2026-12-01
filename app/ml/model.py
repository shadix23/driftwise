"""Маленький U-Net/FPN на энкодере MobileNetV3-Large (ImageNet), выход: логит сорняка в полном разрешении."""
import torch, torch.nn as nn, torch.nn.functional as F
from torchvision.models import mobilenet_v3_large, MobileNet_V3_Large_Weights

MEAN = (0.485, 0.456, 0.406); STD = (0.229, 0.224, 0.225)


def cbr(i, o):
    return nn.Sequential(nn.Conv2d(i, o, 3, padding=1, bias=False), nn.BatchNorm2d(o), nn.ReLU(inplace=True))


class Net(nn.Module):
    def __init__(self, pretrained=True):
        super().__init__()
        m = mobilenet_v3_large(weights=MobileNet_V3_Large_Weights.IMAGENET1K_V2 if pretrained else None)
        f = m.features
        # шаги 2, 4, 8, 16 (каналы 16, 24, 40, 112)
        self.s1, self.s2, self.s3, self.s4 = f[0:2], f[2:4], f[4:7], f[7:13]
        self.register_buffer("mean", torch.tensor(MEAN).view(1, 3, 1, 1))
        self.register_buffer("std", torch.tensor(STD).view(1, 3, 1, 1))
        self.d3 = cbr(112 + 40, 64); self.d2 = cbr(64 + 24, 48); self.d1 = cbr(48 + 16, 32)
        self.d0 = cbr(32 + 3, 24); self.out = nn.Conv2d(24, 1, 1)

    def forward(self, x):  # x: RGB 0..1
        xn = (x - self.mean) / self.std
        e1 = self.s1(xn); e2 = self.s2(e1); e3 = self.s3(e2); e4 = self.s4(e3)
        up = lambda a, b: F.interpolate(a, size=b.shape[-2:], mode="bilinear", align_corners=False)
        d = self.d3(torch.cat([up(e4, e3), e3], 1))
        d = self.d2(torch.cat([up(d, e2), e2], 1))
        d = self.d1(torch.cat([up(d, e1), e1], 1))
        d = self.d0(torch.cat([up(d, x), x], 1))
        return self.out(d)
