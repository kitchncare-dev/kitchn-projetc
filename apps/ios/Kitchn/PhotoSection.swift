import ImageIO
import KitchnCore
import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

/// Photos et vidéos d'une demande : choisies dans la photothèque ou prises sur place.
struct PhotoSection: View {
  let form: NewRequestForm
  @State private var picked: [PhotosPickerItem] = []
  @State private var isPreparing = false
  @State private var isTakingPhoto = false

  var body: some View {
    Section {
      if form.attachedCount > 0 {
        Text(
          form.attachedCount == 1
            ? "1 pièce jointe déjà enregistrée"
            : "\(form.attachedCount) pièces jointes déjà enregistrées"
        )
        .foregroundStyle(Color(.inkMuted))
      }
      ForEach(form.photos) { photo in
        MediaRow(attachment: .photo(photo)) { form.remove(photo) }
      }
      ForEach(form.videos) { video in
        MediaRow(attachment: .video(video.video), notice: video.notice) { form.remove(video) }
      }
      if isPreparing {
        ProgressView("Préparation")
      } else if form.remainingMedia > 0 {
        if UIImagePickerController.isSourceTypeAvailable(.camera) {
          Button(
            form.acceptsVideo ? "Prendre une photo ou une vidéo" : "Prendre une photo",
            systemImage: "camera"
          ) { isTakingPhoto = true }
        }
        PhotosPicker(
          selection: $picked, maxSelectionCount: form.remainingMedia,
          matching: .media(withVideos: form.acceptsVideo),
          // Le fichier d'origine : le serveur convertit, l'iPhone n'a pas à le faire avant
          preferredItemEncoding: .current
        ) {
          Label(
            form.acceptsVideo ? "Choisir des photos ou des vidéos" : "Choisir des photos",
            systemImage: "photo.on.rectangle")
        }
      }
    } header: {
      Text(form.videoLimits == nil ? "Photos" : "Photos et vidéos")
    } footer: {
      Text(hint)
    }
    .onChange(of: picked) { _, items in
      guard !items.isEmpty else { return }
      picked = []
      Task {
        isPreparing = true
        defer { isPreparing = false }
        for item in items { add(await .from(item, limits: form.videoLimits)) }
      }
    }
    .fullScreenCover(isPresented: $isTakingPhoto) {
      Camera(maximumVideoDuration: form.acceptsVideo ? form.videoLimits?.maximumDuration : nil) {
        shot in
        isTakingPhoto = false
        guard let shot else { return }
        Task {
          isPreparing = true
          defer { isPreparing = false }
          add(await .from(shot, limits: form.videoLimits))
        }
      }
      .ignoresSafeArea()
    }
  }

  private var hint: String {
    let photos = "Facultatif : la plaque signalétique, le message d'erreur"
    guard let limits = form.videoLimits else { return "\(photos)." }
    return
      "\(photos), une vidéo du bruit ou de la fuite (coupée au-delà de \(limits.maximumDuration) secondes)."
  }

  private func add(_ media: PreparedMedia) {
    switch media {
    case .ready(let attachment, let notice): form.add(attachment, notice: notice)
    case .refused(let reason): form.report(reason)
    }
  }
}

private struct MediaRow: View {
  let attachment: Attachment
  var notice: String?
  let remove: @MainActor () -> Void

  var body: some View {
    HStack {
      AttachmentThumbnail(attachment: attachment, side: 56)
      VStack(alignment: .leading, spacing: 4) {
        Text(isVideo ? "Vidéo" : "Photo")
        if let notice { ShorteningNotice(text: notice) }
      }
      Spacer()
      Button(
        isVideo ? "Retirer cette vidéo" : "Retirer cette photo", systemImage: "xmark",
        action: remove
      )
      .labelStyle(.iconOnly)
      .buttonStyle(.borderless)
      .tint(Color(.ink))
      .frame(minWidth: 44, minHeight: 44)
    }
  }

  private var isVideo: Bool { if case .video = attachment { true } else { false } }
}

/// Photo choisie, pas encore envoyée.
struct PhotoThumbnail: View {
  let photo: UploadedFile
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
          .overlay { if photo.isPDF { Image(systemName: "doc.text") } }
      }
    }
    .frame(width: side, height: side)
    .clipShape(.rect(cornerRadius: 8))
    .accessibilityHidden(true)
    .task(id: photo.id) {
      guard !photo.isPDF else { return }
      thumbnail = await UIImage(data: photo.data)?
        .byPreparingThumbnail(ofSize: CGSize(width: side * 3, height: side * 3))
    }
  }
}

/// Photo prête à l'envoi : 3 000 points au plus de côté, JPEG à 90 %, comme sur le site. La position GPS et les autres
/// informations de l'appareil n'y sont pas recopiées. `nil` si l'image est illisible.
func reducedPhoto(_ data: Data) async -> Data? {
  await Task.detached { () -> Data? in
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: 3000,
    ]
    let output = NSMutableData()
    guard let source = CGImageSourceCreateWithData(data as CFData, nil),
      let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
      let destination = CGImageDestinationCreateWithData(
        output, UTType.jpeg.identifier as CFString, 1, nil)
    else { return nil }
    let quality = [kCGImageDestinationLossyCompressionQuality: 0.9]
    CGImageDestinationAddImage(destination, image, quality as CFDictionary)
    return CGImageDestinationFinalize(destination) ? output as Data : nil
  }.value
}
