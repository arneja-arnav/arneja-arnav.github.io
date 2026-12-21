+++
title = 'MRI brain scan classifier'
description = 'A Django web app that takes an uploaded brain MRI image and shows which of four classes a trained model predicts.'
date = 2023-04-21
draft = false
tags = ['Python', 'Django', 'TensorFlow', 'Keras', 'OpenCV', 'Bootstrap']
link = 'https://github.com/arneja-arnav/MRI_classification_WebGUI'
+++

## What it is

A small web interface for a brain MRI image classifier. You upload an image and the page tells you whether the model predicts a glioma tumour, a meningioma tumour, a pituitary tumour or no tumour, with a percentage for each of the four classes.

## What I did

I built the Django app around a saved Keras model (`effnet.h5`): the upload form, the code that resizes the image with OpenCV and runs the prediction, and the results page. The page layout started from a free Bootstrap template.
