import AVFoundation
import CoreTransferable
import KitchnCore
import SwiftUI

/// Vidéo choisie dans la photothèque. Le système efface son fichier dès la fin de l'import : la copie se fait ici.
struct PickedVideo: Transferable {
  let video: UploadedVideo

  static var transferRepresentation: some TransferRepresentation {
    FileRepresentation(importedContentType: .movie) { received in
      guard let video = UploadedVideo(copying: received.file) else {
        throw CocoaError(.fileReadUnknown)
      }
      return PickedVideo(video: video)
    }
  }
}

/// Durée en secondes ; `nil` si elle est illisible.
func videoDuration(_ url: URL) async -> Double? {
  try? await AVURLAsset(url: url).load(.duration).seconds
}

/// Copie réduite à ses premières secondes, sans perte de qualité ; `nil` si la vidéo ne peut pas être coupée.
func shortened(_ video: UploadedVideo, to seconds: Int) async -> UploadedVideo? {
  let asset = AVURLAsset(url: video.url)
  guard let export = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetPassthrough)
  else { return nil }
  export.timeRange = CMTimeRange(
    start: .zero, duration: CMTime(value: CMTimeValue(seconds), timescale: 1))
  let output = URL.temporaryDirectory.appending(path: "\(UUID().uuidString).mov")
  defer { try? FileManager.default.removeItem(at: output) }
  guard (try? await export.export(to: output, as: .mov)) != nil else { return nil }
  return UploadedVideo(copying: output)
}

private func firstFrame(_ url: URL) async -> UIImage? {
  let generator = AVAssetImageGenerator(asset: AVURLAsset(url: url))
  generator.appliesPreferredTrackTransform = true
  generator.maximumSize = CGSize(width: 720, height: 720)
  return (try? await generator.image(at: .zero).image).map { UIImage(cgImage: $0) }
}

/// Vidéo choisie, pas encore envoyée.
struct VideoThumbnail: View {
  let video: UploadedVideo
  let side: CGFloat
  @State private var thumbnail: UIImage?

  var body: some View {
    Group {
      if let thumbnail {
        Image(uiImage: thumbnail)
          .resizable()
          .scaledToFill()
      } else {
        Color(.ink).opacity(0.08)
      }
    }
    .frame(width: side, height: side)
    .overlay { PlayMark() }
    .clipShape(.rect(cornerRadius: 8))
    .accessibilityHidden(true)
    .task(id: video.id) { thumbnail = await firstFrame(video.url) }
  }
}

struct AttachmentThumbnail: View {
  let attachment: Attachment
  let side: CGFloat

  var body: some View {
    switch attachment {
    case .photo(let photo): PhotoThumbnail(photo: photo, side: side)
    case .video(let video): VideoThumbnail(video: video, side: side)
    }
  }
}
