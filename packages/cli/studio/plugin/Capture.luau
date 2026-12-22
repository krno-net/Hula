-- StudioCaptureService sees the viewport, not a dock. Mirror the preview for one bounded capture.
local Capture = {}
local margin = 2

local function guarded(pixels, offset)
	return math.abs(buffer.readu8(pixels, offset) - 35) <= 3
		and math.abs(buffer.readu8(pixels, offset + 1) - 202) <= 3
		and math.abs(buffer.readu8(pixels, offset + 2) - 141) <= 3
end

function Capture.extract(pixels, w, h)
	local stride = (w + 2 * margin) * 4
	local length = stride * (h + 2 * margin)
	assert(buffer.len(pixels) == length, "ERR_CAPTURE_SIZE")
	-- Reject frames where Studio excluded, shifted or covered the mirror.
	for x = 0, stride - 4, 4 do
		assert(guarded(pixels, x) and guarded(pixels, length - stride + x), "ERR_CAPTURE_GUARD")
	end
	local output = buffer.create(w * h * 4)
	for row = 0, h - 1 do
		local start = (row + margin) * stride
		assert(guarded(pixels, start) and guarded(pixels, start + stride - 4), "ERR_CAPTURE_GUARD")
		buffer.copy(output, row * w * 4, pixels, start + margin * 4, w * 4)
	end
	return output
end

function Capture.read(host, live)
	local maxPixels = require(script.Parent.Protocol).limits.maxCapturePixels
	local service = game:GetService("StudioCaptureService")
	if not service:CanCaptureScreenshot() then
		assert(service:RequestScreenshotPermissionAsync(), "ERR_CAPTURE_PERMISSION")
	end
	assert(live() and service:CanCaptureScreenshot(), "ERR_CAPTURE_UNAVAILABLE")
	local w, h = math.round(host.AbsoluteSize.X), math.round(host.AbsoluteSize.Y)
	assert(w > 0 and h > 0 and w * h <= maxPixels, "ERR_CAPTURE_SIZE")
	local region = Vector2.new(w + 2 * margin, h + 2 * margin)
	local viewport = workspace.CurrentCamera.ViewportSize
	assert(region.X <= viewport.X and region.Y <= viewport.Y, "ERR_CAPTURE_SIZE")
	local screen = Instance.new("ScreenGui")
	local image
	local ok, result = pcall(function()
		screen.Name = "HulaAgentMirror"
		screen.Archivable = false
		screen.ScreenInsets = Enum.ScreenInsets.None
		screen.DisplayOrder = 1000000
		screen.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
		local border = Instance.new("Frame")
		border.Size = UDim2.fromOffset(region.X, region.Y)
		border.BorderSizePixel = 0
		border.BackgroundColor3 = Color3.fromRGB(35, 202, 141)
		border.Parent = screen
		local surface = Instance.new("Frame")
		surface.Size = UDim2.fromOffset(w, h)
		surface.Position = UDim2.fromOffset(margin, margin)
		surface.ClipsDescendants = true
		surface.BorderSizePixel = 0
		surface.BackgroundColor3 = settings().Studio.Theme:GetColor(Enum.StudioStyleGuideColor.MainBackground)
		surface.Parent = border
		local copy = host:Clone()
		copy.Position = UDim2.new()
		copy.Parent = surface
		for _, item in copy:GetDescendants() do
			if item:IsA("LuaSourceContainer") then item:Destroy()
			elseif item:IsA("TextBox") then item.Text = "" end
		end
		screen.Parent = game:GetService("CoreGui")
		task.wait(0.1)
		assert(live() and host.AbsoluteSize == Vector2.new(w, h), "ERR_CHANGED")
		image = service:CaptureScreenshot({
			Position = Vector2.zero, CaptureSize = region, OutputSize = region,
			Format = Enum.StudioCaptureScreenshotFormat.RGBA8, UICaptureMode = Enum.UICaptureMode.All,
		})
		local deadline = os.clock() + 3
		while image.BufferStatus ~= Enum.StudioCaptureBufferStatus.Ready do
			assert(live() and os.clock() < deadline and image.BufferStatus ~= Enum.StudioCaptureBufferStatus.Error, "ERR_CAPTURE_UNAVAILABLE")
			task.wait()
		end
		screen:Destroy()
		local pixels = Capture.extract(image:GetBuffer(), w, h)
		return buffer.tostring(game:GetService("EncodingService"):Base64Encode(pixels))
	end)
	screen:Destroy()
	if image then image:Destroy() end
	if not ok then error(result) end
	return result
end

return Capture
