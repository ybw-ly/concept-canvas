from PIL import Image, ImageDraw

S = 256
img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)

# 深色圆角底板
d.rounded_rectangle([6, 6, S - 6, S - 6], radius=54, fill=(13, 16, 22, 255))
d.rounded_rectangle([6, 6, S - 6, S - 6], radius=54, outline=(44, 54, 72, 255), width=3)

# 三根经线
accent = (110, 168, 254, 255)
for x, y, w, h in [(86, 84, 15, 88), (120, 64, 15, 128), (154, 94, 15, 78)]:
    d.rounded_rectangle([x, y, x + w, y + h], radius=8, fill=accent)

# 一根纬线
d.rounded_rectangle([74, 150, 182, 157], radius=4, fill=(224, 164, 88, 235))

img.save(
    '<WORKSPACE>/agentworkplace3/weave/launcher/icon.ico',
    sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)],
)
print('icon.ico written')
